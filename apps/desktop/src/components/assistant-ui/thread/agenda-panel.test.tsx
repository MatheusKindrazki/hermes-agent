import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'

import { AgendaPanel, parseTimedAgenda } from './agenda-panel'

const text = '**Applause Vision 2027 — pauta de 50 minutos**\nObjetivo: definir prioridades.\n- **0–15 min | Pilotos:** Evidências.\n- **15–35 min | Prioridades:** Escolher três.\n- **35–50 min | Validação:** Definir responsáveis.'
it('preserves the objective, intervals and details in the visual agenda', () => {
  const agenda = parseTimedAgenda(text)!
  render(<AgendaPanel agenda={agenda} />)
  expect(agenda.total).toBe(50)
  expect(screen.getByText('Escolher três.').closest('details')).toBeTruthy()
  expect(screen.getByText('Objetivo: definir prioridades.')).toBeTruthy()
})
it('preserves original markdown for extra material and non-contiguous intervals', () => {
  expect(parseTimedAgenda(text + '\nFonte: exemplo')).toBeNull()
  expect(parseTimedAgenda(text.replace('15–35', '20–35'))).toBeNull()
})
