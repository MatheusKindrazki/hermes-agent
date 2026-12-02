import type { PromptSubmitParams } from '@hermes/shared'

import type { SessionOwnerScope } from '@/store/session-request-router'

// Which gateways refused prompt.submit's `display_text` as an unknown key. Both dispatchers validate
// params against the declared contract BEFORE any handler runs (tui_gateway/rpc_dispatch.py and
// gateway/session_controls.py), so a release older than the field answers a pre-admission refusal.
// The desktop learns that from the refusal itself and remembers it for this process only — an
// upgraded gateway keeps working either way, the label is merely skipped until the next launch.
// Keyed by the send's owner connection, the scope the prepared-submission journal already uses; a
// send without a routed owner shares the ambient key.
const lacking = new Set<string>()

export function displayTextProbeKey(owner: SessionOwnerScope): string {
  if (owner && typeof owner === 'object') {
    return owner.connectionId
  }

  return typeof owner === 'string' && owner ? owner : 'ambient'
}

export function gatewayLacksDisplayText(key: string): boolean {
  return lacking.has(key)
}

export function markGatewayLacksDisplayText(key: string): void {
  lacking.add(key)
}

/** Tests only: forget every probed gateway. */
export function resetDisplayTextProbes(): void {
  lacking.clear()
}

// The contract caps the label; the gateway would truncate anyway, the client just never sends more.
const MAX_DISPLAY_TEXT = 240

/** prompt.submit's `display_text`: what the transcript shows for a send whose text is not what the
 *  person typed (an A2UI card reply travels as a JSON envelope; a /skill send as the expanded body).
 *  The gateway persists it as `display_metadata.display_text`, so history reads like the bubble. */
export function displayTextParams(displayText: string | undefined): Pick<PromptSubmitParams, 'display_text'> {
  const label = displayText?.trim().slice(0, MAX_DISPLAY_TEXT)

  return label ? { display_text: label } : {}
}

/** A gateway refusing `display_text` as an unknown params key BEFORE admission. Both dispatchers
 *  validate params against the declared contract before any handler runs: the legacy route answers
 *  4000 and names the offending key only in its message (`invalid params for prompt.submit:
 *  display_text: Extra inputs are not permitted`, tui_gateway/contracts/registry.validate_params);
 *  the canonical owner answers 4001 `invalid_params` with the keys in `data.fields`
 *  (gateway/session_controls.py). The key has to be named: the same 4000 also refuses
 *  `submission_id` on a backend that lacks it, and treating that as ours drops the label from every
 *  later send of the session (measured 2026-12-01 against the Mac mini gateway). */
export function isUnknownParamRefusal(error: unknown): boolean {
  if (!error || typeof error !== 'object' || !('code' in error)) {
    return false
  }

  const { code, data, message } = error as { code?: unknown; data?: unknown; message?: unknown }
  const named = typeof message === 'string' && /\bdisplay_text\b/.test(message)

  if (code === 4000) {
    return named
  }

  const detail = data as { reason?: unknown; fields?: unknown } | undefined

  return (
    code === 4001 &&
    detail?.reason === 'invalid_params' &&
    (Array.isArray(detail.fields) ? detail.fields.includes('display_text') : named)
  )
}

/** Send once with the label. A gateway older than `display_text` refuses it as an unknown key
 *  before admitting anything: remember that gateway and resend the identical submission without
 *  the label. The text still lands; only that row's label is lost. Every other error propagates. */
export async function submitWithDisplayTextFallback<T>(
  owner: SessionOwnerScope,
  params: Record<string, unknown>,
  send: (params: Record<string, unknown>) => Promise<T>
): Promise<T> {
  const key = displayTextProbeKey(owner)

  if (gatewayLacksDisplayText(key)) {
    delete params.display_text
  }

  try {
    return await send(params)
  } catch (error) {
    if (!('display_text' in params) || !isUnknownParamRefusal(error)) {
      throw error
    }

    markGatewayLacksDisplayText(key)
    const { display_text: _label, ...withoutLabel } = params

    return send(withoutLabel)
  }
}
