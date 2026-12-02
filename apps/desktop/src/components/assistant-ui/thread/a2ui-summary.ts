// One-line labels for an A2UI card reply. The agent receives a JSON envelope; the person reads a
// label. Pure, so the live card (the optimistic bubble and prompt.submit's `display_text`) and
// hydration (rows a gateway older than `display_text` stored as the bare envelope) apply one rule.
import type { Surface } from './a2ui-surface'

export const DEFAULT_REPLY_LABEL = 'Resposta ao formulário'
const MAX_LABEL = 200
const SEPARATOR = ' · '
// Envelope detection runs on the render path of every user bubble; never parse a huge paste.
const MAX_ENVELOPE = 32_768
const ENVELOPE_KEYS = new Set(['version', 'action', 'replyTo'])

export interface A2uiReplyAction {
  name: string
  sourceComponentId?: string
  context?: Record<string, string>
}

export interface A2uiReplyEnvelope {
  version: '1.0'
  action: A2uiReplyAction
  replyTo?: string
}

function capped(label: string): string {
  return label.length > MAX_LABEL ? label.slice(0, MAX_LABEL - 1) + '…' : label
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

/** `Button · Field: value · …` — the clicked button, then every text field it bound, in the
 *  button's own order. Literal context entries (a choice's `option`/`label`) are not fields. */
export function summarizeA2uiAction(surface: Surface, action: A2uiReplyAction, buttonLabel?: string | null): string {
  const fieldLabels = new Map<string, string>()

  for (const node of surface.components) {
    const path = node.component === 'TextField' ? (node.value?.['@path'] ?? node.value?.path) : undefined

    if (typeof path === 'string') {
      fieldLabels.set(path, typeof node.label === 'string' && node.label.trim() ? node.label.trim() : path.slice(1))
    }
  }

  const button = surface.components.find(node => node.id === action.sourceComponentId)
  const parts = [buttonLabel?.trim() || DEFAULT_REPLY_LABEL]

  for (const [key, spec] of Object.entries(button?.action?.event.context ?? {})) {
    const label = typeof spec === 'object' ? fieldLabels.get(spec['@path'] ?? spec.path ?? '') : undefined
    const value = action.context?.[key]?.trim()

    if (label && value) {
      parts.push(`${label}: ${value}`)
    }
  }

  return capped(parts.join(SEPARATOR))
}

/** The text is exactly the envelope a card reply sends (`a2ui-reply.tsx`), else null. */
export function a2uiReplyEnvelope(text: string): A2uiReplyEnvelope | null {
  const source = text.trim()

  if (source.length > MAX_ENVELOPE || !source.startsWith('{') || !source.includes('"action"')) {
    return null
  }

  let parsed: unknown

  try {
    parsed = JSON.parse(source)
  } catch {
    return null
  }

  if (!isRecord(parsed) || parsed.version !== '1.0' || !Object.keys(parsed).every(key => ENVELOPE_KEYS.has(key))) {
    return null
  }

  const { action, replyTo } = parsed

  if (
    (replyTo !== undefined && typeof replyTo !== 'string') ||
    !isRecord(action) ||
    typeof action.name !== 'string' ||
    !action.name.trim()
  ) {
    return null
  }

  if (
    action.context !== undefined &&
    (!isRecord(action.context) || !Object.values(action.context).every(value => typeof value === 'string'))
  ) {
    return null
  }

  return parsed as unknown as A2uiReplyEnvelope
}

/** What a stored reply reads as when no label was persisted with it: its fields, else the action. */
export function summarizeA2uiReplyEnvelope(text: string): string | undefined {
  const envelope = a2uiReplyEnvelope(text)

  if (!envelope) {
    return undefined
  }

  const fields = Object.entries(envelope.action.context ?? {})
    .filter(([, value]) => value.trim())
    .map(([key, value]) => `${key}: ${value.trim()}`)

  return capped(fields.length ? fields.join(SEPARATOR) : envelope.action.name.replace(/_/g, ' '))
}
