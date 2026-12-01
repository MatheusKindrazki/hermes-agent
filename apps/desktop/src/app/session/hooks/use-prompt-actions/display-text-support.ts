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
