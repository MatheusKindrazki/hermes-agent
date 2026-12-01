import { expect, it } from 'vitest'

import { type ChatMessage, chatMessageText, toChatMessages } from '@/lib/chat-messages'

import { reconcileResumeMessages } from './utils'

// The optimistic bubble of a card reply shows the label the card built; the stored row an older
// gateway returns is the JSON envelope. Hydration reads that row as its fields, and reconcile keeps
// the authoritative readable text: the bubble must never flip back to JSON on resume.
it('keeps a hydrated card reply readable instead of flipping the bubble back to the envelope', () => {
  const envelope = JSON.stringify({
    version: '1.0',
    action: { name: 'confirmar', surfaceId: 'teste-largura', sourceComponentId: 'btn', context: { Assunto: 'Aurora 731', Minutos: '37' } },
    replyTo: '1796135918.833812-11-assistant'
  })

  const previous: ChatMessage[] = [
    { id: 'user-reply-1', role: 'user', parts: [{ type: 'text', text: 'Confirmar teste · Assunto: Aurora 731 · Minutos: 37' }], pending: true }
  ]

  const next = toChatMessages([{ role: 'user', content: envelope, timestamp: 200, row_id: 11 }] as never)
  const [out] = reconcileResumeMessages(next, previous)

  expect(chatMessageText(out)).toBe('Assunto: Aurora 731 · Minutos: 37')
  expect(chatMessageText(out)).not.toContain('"version"')
})
