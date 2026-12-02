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

  it('still refuses an object that is not a binding', () => {
    expect(() =>
      renderSurface(
        surface([
          { id: 'root', component: 'Column', children: ['b'] },
          { id: 'b', component: 'Button', child: 'l', action: { event: { name: 'x', context: { bad: { nested: 1 } } } } },
          { id: 'l', component: 'Text', text: 'x' }
        ]),
        vi.fn()
      )
    ).toThrow()
  })
})
