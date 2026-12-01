import { describe, expect, it } from 'vitest'

import { toChatMessages } from './hydration'
import { chatMessageText } from './parts'

// A card reply (A2UI) is stored as the JSON envelope the agent reads. The row the person sees is
// the label the sender persisted with it, or, for a row stored before `display_text` existed, a
// summary of the envelope's fields.
const envelope = JSON.stringify({
  version: '1.0',
  action: {
    name: 'confirmar',
    surfaceId: 'teste-largura',
    sourceComponentId: 'btn',
    timestamp: '2026-12-01T14:39:28.866Z',
    context: { Assunto: 'Aurora 731', Minutos: '37' }
  },
  replyTo: '1796135918.833812-11-assistant'
})

const label = 'Confirmar teste · Assunto: Aurora 731 · Minutos: 37'

const hydrateUser = (row: Record<string, unknown>) => {
  const [user, reply] = toChatMessages([
    { role: 'user', timestamp: 200, row_id: 11, ...row },
    { role: 'assistant', content: 'Anotado.', timestamp: 201, row_id: 12 }
  ] as never)

  expect(reply.role).toBe('assistant')

  return user
}

describe('a user row that is an A2UI card reply', () => {
  it('shows the label the sender persisted with it', () => {
    expect(chatMessageText(hydrateUser({ content: envelope, display_metadata: { display_text: label } }))).toBe(label)
  })

  it('reads the label from metadata an older transport left as a JSON string', () => {
    const user = hydrateUser({ content: envelope, display_metadata: JSON.stringify({ display_text: label }) })

    expect(chatMessageText(user)).toBe(label)
  })

  it('summarizes the envelope when the row was stored without a label', () => {
    expect(chatMessageText(hydrateUser({ content: envelope }))).toBe('Assunto: Aurora 731 · Minutos: 37')
  })

  it('ignores a blank label and falls back to the envelope', () => {
    expect(chatMessageText(hydrateUser({ content: envelope, display_metadata: { display_text: '  ' } }))).toBe(
      'Assunto: Aurora 731 · Minutos: 37'
    )
  })

  it('leaves prose and JSON that is not a reply envelope alone', () => {
    expect(chatMessageText(hydrateUser({ content: 'hello' }))).toBe('hello')

    const other = JSON.stringify({ version: '1.0', action: { name: 'x' }, extra: 1 })

    expect(chatMessageText(hydrateUser({ content: other }))).toBe(other)
  })

  it('keeps the gateway-projected text when history already carries the label', () => {
    const user = hydrateUser({ content: envelope, text: label, display_content: label, display_metadata: { display_text: label } })

    expect(chatMessageText(user)).toBe(label)
  })
})
