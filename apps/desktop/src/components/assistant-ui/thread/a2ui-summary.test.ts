import { describe, expect, it } from 'vitest'

import { parseReply } from './a2ui-input'
import { a2uiReplyEnvelope, summarizeA2uiAction, summarizeA2uiReplyEnvelope } from './a2ui-summary'
import type { Surface } from './a2ui-surface'
import { choiceSurface } from './choice-surface'

const CATALOG = 'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json'

// The Aurora test card: two text fields in a row and one button binding both.
const aurora: Surface = {
  surfaceId: 'teste-largura',
  components: [
    { id: 'root', component: 'Column', children: ['row', 'btn'] },
    { id: 'row', component: 'Row', children: ['assunto', 'minutos'] },
    { id: 'assunto', component: 'TextField', label: 'Assunto', value: { '@path': '/Assunto' } },
    { id: 'minutos', component: 'TextField', label: 'Minutos', value: { '@path': '/Minutos' } },
    {
      id: 'btn',
      component: 'Button',
      child: 'btn-label',
      action: { event: { name: 'confirmar', context: { Assunto: { '@path': '/Assunto' }, Minutos: { '@path': '/Minutos' } } } }
    },
    { id: 'btn-label', component: 'Text', text: 'Confirmar teste' }
  ],
  dataModel: { Assunto: '', Minutos: '' }
}

const auroraAction = (context: Record<string, string>) => ({
  name: 'confirmar',
  surfaceId: 'teste-largura',
  sourceComponentId: 'btn',
  timestamp: '2026-12-01T14:39:28.866Z',
  context
})

// The row the current Mac mini release stored for that reply: the bare envelope, no label.
const storedEnvelope = JSON.stringify({
  version: '1.0',
  action: auroraAction({ Assunto: 'Aurora 731', Minutos: '37' }),
  replyTo: '1796135918.833812-11-assistant'
})

describe('summarizeA2uiAction', () => {
  it('names the button, then every text field the button bound, in order', () => {
    expect(summarizeA2uiAction(aurora, auroraAction({ Assunto: 'Aurora 731', Minutos: '37' }), 'Confirmar teste')).toBe(
      'Confirmar teste · Assunto: Aurora 731 · Minutos: 37'
    )
  })

  it('omits empty fields and literal context entries such as a choice option', () => {
    expect(summarizeA2uiAction(aurora, auroraAction({ Assunto: '', Minutos: ' 37 ' }), 'Confirmar teste')).toBe(
      'Confirmar teste · Minutos: 37'
    )

    const options = '**A. Natureza:** Parque Tanguá\n\n**B. Arte e café:** Museu\n\n**C. Gastronomia:** Mercado'
    const [message] = parseReply(choiceSurface(options + '\n\nQual você prefere: A, B ou C?')!, CATALOG)
    const choice = { name: 'select_option', sourceComponentId: 'pick-B', context: { option: 'B', label: 'Arte e café' } }

    expect(summarizeA2uiAction(message.createSurface, choice, 'Arte e café')).toBe('Arte e café')
  })

  it('falls back to a generic label without a button text and caps the length', () => {
    expect(summarizeA2uiAction(aurora, auroraAction({}), '  ')).toBe('Resposta ao formulário')

    const long = summarizeA2uiAction(aurora, auroraAction({ Assunto: 'x'.repeat(300) }), 'Confirmar teste')

    expect(long).toHaveLength(200)
    expect(long.endsWith('…')).toBe(true)
  })
})

describe('summarizeA2uiReplyEnvelope', () => {
  it('reads a stored reply row as its fields', () => {
    expect(summarizeA2uiReplyEnvelope(storedEnvelope)).toBe('Assunto: Aurora 731 · Minutos: 37')
  })

  it('falls back to the action name when the reply carries no fields', () => {
    const bare = JSON.stringify({ version: '1.0', action: { name: 'select_option', context: {} } })

    expect(summarizeA2uiReplyEnvelope(bare)).toBe('select option')
    expect(summarizeA2uiReplyEnvelope(JSON.stringify({ version: '1.0', action: { name: 'confirmar' } }))).toBe('confirmar')
  })

  it('leaves prose and JSON that is not exactly a reply envelope alone', () => {
    for (const text of [
      'Hello',
      '{"version":"1.0"}',
      '[{"version":"1.0","action":{"name":"x"}}]',
      JSON.stringify({ version: '2.0', action: { name: 'x' } }),
      JSON.stringify({ version: '1.0', action: { name: 'x' }, extra: 1 }),
      JSON.stringify({ version: '1.0', action: { name: '' } }),
      JSON.stringify({ version: '1.0', action: { name: 'x', context: { n: 1 } } }),
      JSON.stringify({ version: '1.0', action: { name: 'x' }, replyTo: 7 }),
      '{"action": not json'
    ]) {
      expect(a2uiReplyEnvelope(text), text).toBeNull()
      expect(summarizeA2uiReplyEnvelope(text), text).toBeUndefined()
    }
  })
})
