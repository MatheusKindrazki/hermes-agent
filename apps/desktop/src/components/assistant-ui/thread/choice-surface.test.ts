import { expect, it, vi } from 'vitest'

import { parseReply } from './a2ui-input'
import { renderSurface } from './a2ui-surface'
import { choiceSurface } from './choice-surface'

const options = '**A. Natureza:** Parque Tanguá\n\n**B. Arte e café:** Museu\n\n**C. Gastronomia:** Mercado'
const text = options + '\n\nQual você prefere: **A, B ou C**? Com a sua escolha, monto o roteiro.'

it('renders the Curitiba reply from an older gateway and submits the selected option', () => {
  const [message] = parseReply(choiceSurface(text)!, 'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json')
  const submit = vi.fn()
  const buttons = renderSurface(message.createSurface, submit).querySelectorAll('button')
  expect(Array.from(buttons, b => b.textContent)).toEqual(['A. Natureza', 'B. Arte e café', 'C. Gastronomia'])
  buttons[1].click()
  expect(submit).toHaveBeenCalledWith(expect.objectContaining({ context: { option: 'B', label: 'Arte e café' } }), 'B. Arte e café')
})

it('leaves informational lists and existing A2UI surfaces alone', () => {
  expect(choiceSurface(options)).toBeUndefined()
  expect(choiceSurface(text + '\n```a2ui\n[]\n```')).toBeUndefined()
})
