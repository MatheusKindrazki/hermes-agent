import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'

import A2uiFallback from './a2ui-fallback'

afterEach(cleanup)

it('keeps the source behind a toggle instead of showing raw JSON', () => {
  const code = '[{"version":"1.0","createSurface":{"surfaceId":"x"}}]'
  const view = render(<A2uiFallback code={code} />)

  expect(view.getByRole('status').textContent).toContain('Não consegui montar os cards')
  expect(view.container.querySelector('pre')).toBeNull()
  fireEvent.click(view.getByRole('button', { name: 'Ver detalhes' }))
  expect(view.container.querySelector('pre')?.textContent).toBe(code)
  fireEvent.click(view.getByRole('button', { name: 'Ocultar detalhes' }))
  expect(view.container.querySelector('pre')).toBeNull()
})
