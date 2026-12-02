import { describe, expect, it, vi } from 'vitest'

import { renderSurface, type Surface } from './a2ui-surface'

function surface(components: object[], dataModel: Record<string, string> = {}): Surface {
  return { surfaceId: 's', components, dataModel } as unknown as Surface
}

describe('renderSurface tolerance', () => {
  it('passes a numeric or boolean literal in a button context through as text instead of failing the surface', () => {
    const submit = vi.fn()

    const el = renderSurface(
      surface([
        { id: 'root', component: 'Column', children: ['more'] },
        {
          id: 'more',
          component: 'Button',
          child: 'label',
          action: { event: { name: 'ver_mais', context: { batchId: 'lote-1', offset: 3, urgent: true } } }
        },
        { id: 'label', component: 'Text', text: 'Ver mais' }
      ]),
      submit
    )

    el.querySelector('button')!.click()
    expect(submit).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'ver_mais', context: { batchId: 'lote-1', offset: '3', urgent: 'true' } }),
      'Ver mais'
    )
  })

  it('renders a text field without a value binding and edits a key named after the field', () => {
    const edits: [string, string][] = []

    const el = renderSurface(
      surface([
        { id: 'root', component: 'Column', children: ['topic', 'send'] },
        { id: 'topic', component: 'TextField', label: 'Assunto' },
        {
          id: 'send',
          component: 'Button',
          child: 'send-label',
          action: { event: { name: 'go', context: { topic: { '@path': '/topic' } } } }
        },
        { id: 'send-label', component: 'Text', text: 'Enviar' }
      ]),
      vi.fn(),
      (field, value) => edits.push([field, value])
    )

    const input = el.querySelector('input')!
    input.value = 'Retro'
    input.dispatchEvent(new Event('input'))
    expect(edits).toEqual([['topic', 'Retro']])
  })

  it('reads nested paths, the spec binding forms and literals, so one odd value never drops the surface', () => {
    const submit = vi.fn()

    const el = renderSurface(
      surface(
        [
          { id: 'root', component: 'Column', children: ['title', 'who', 'act'] },
          { id: 'title', component: 'Text', text: { '@path': '/refund/title' } },
          { id: 'who', component: 'Text', text: { literalString: 'Financeiro' } },
          {
            id: 'act',
            component: 'Button',
            child: 'act-label',
            action: {
              event: {
                name: 'open',
                context: { id: { path: '/refund/id' }, n: { literalNumber: 2 }, flag: { literalBoolean: false }, odd: { nested: 1 }, missing: { '@path': '/nope' } }
              }
            }
          },
          { id: 'act-label', component: 'Text', text: 'Abrir' }
        ],
        { refund: { id: 'r-1', title: 'AWS · Faturas' } } as unknown as Record<string, string>
      ),
      submit
    )

    expect([...el.querySelectorAll('span')].map(s => s.textContent)).toEqual(['AWS · Faturas', 'Financeiro', 'Abrir'])
    el.querySelector('button')!.click()
    expect(submit).toHaveBeenCalledWith(
      expect.objectContaining({ context: { id: 'r-1', n: '2', flag: 'false', odd: '', missing: '' } }),
      'Abrir'
    )
  })

  it('still refuses a component outside the catalog', () => {
    expect(() =>
      renderSurface(
        surface([
          { id: 'root', component: 'Column', children: ['d'] },
          { id: 'd', component: 'Divider' }
        ]),
        vi.fn()
      )
    ).toThrow('Unsupported component')
  })
})
