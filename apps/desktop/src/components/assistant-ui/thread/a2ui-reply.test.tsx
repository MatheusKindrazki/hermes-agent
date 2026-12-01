import { cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import { atom } from 'nanostores'
import { afterEach, expect, it, vi } from 'vitest'

import type * as SessionModule from '@/app/chat/session-view'
import { ReplySubmitContext, type SessionView, useSessionView } from '@/app/chat/session-view'

import A2uiReply from './a2ui-reply'

vi.mock('@/app/chat/session-view', async original => ({
  ...(await original<typeof SessionModule>()),
  useSessionView: vi.fn()
}))
const thread = { getState: () => ({ messages: [{ id: 'card' }, { id: 'later' }] }) }
vi.mock('@assistant-ui/react', () => ({ useThreadRuntime: () => thread, useAuiState: () => 'card' }))
afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
})

it('resumes the originating card after remount and only acknowledges gateway admission', async () => {
  vi.stubGlobal('navigator', { locks: { request: (_: string, run: () => Promise<void>) => run() } })
  const view = { $runtimeId: atom('runtime'), $storedId: atom('session'), $busy: atom(false) }
  vi.mocked(useSessionView).mockReturnValue(view as unknown as SessionView)
  const submit = vi.fn<NonNullable<React.ContextType<typeof ReplySubmitContext>>>()
  submit.mockResolvedValueOnce(false).mockImplementationOnce(async (_, opts) => {
    opts.onAccepted?.({ runtimeSessionId: 'runtime', storedSessionId: 'session' })

    return true
  })

  const surface = {
    surfaceId: 'agenda',
    catalogId: 'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json',
    components: [
      { id: 'root', component: 'Column', children: ['subject', 'minutes', 'send'] },
      ...['subject', 'minutes'].map(id => ({ id, component: 'TextField', label: id, value: { '@path': '/' + id } })),
      {
        id: 'send',
        component: 'Button',
        child: 'label',
        action: {
          event: {
            name: 'plan',
            context: { subject: { '@path': '/subject' }, minutes: { '@path': '/minutes' } }
          }
        }
      },
      { id: 'label', component: 'Text', text: 'Enviar' }
    ],
    dataModel: { subject: '', minutes: '' }
  }

  const text = ['```a2ui', JSON.stringify([{ version: '1.0', createSurface: surface }]), '```'].join('\n')

  const mount = () =>
    render(
      <ReplySubmitContext.Provider value={submit}>
        <A2uiReply text={text} />
      </ReplySubmitContext.Provider>
    )

  let card = mount()
  // Prose-pill skins size `.aui-md` to its content; the slot is what keeps a surface full width.
  expect(card.container.querySelector("[data-slot='kindra-a2ui-surface']")).not.toBeNull()
  fireEvent.input(card.getByLabelText('subject'), { target: { value: 'Vision' } })
  fireEvent.input(card.getByLabelText('minutes'), { target: { value: '37' } })
  card.unmount()
  card = mount()
  expect((card.getByLabelText('minutes') as HTMLInputElement).value).toBe('37')
  expect((card.getByLabelText('subject') as HTMLInputElement).value).toBe('Vision')
  fireEvent.click(card.getByRole('button'))
  await card.findByText(/Envio sem confirmação/)
  card.unmount()
  card = mount()
  fireEvent.click(card.getByRole('button'))
  await card.findByText('Resposta recebida')
  const [[first, opts], [retry, retryOpts]] = submit.mock.calls
  expect(retry).toBe(first)
  expect(JSON.parse(retry).action.context).toEqual({ subject: 'Vision', minutes: '37' })
  // The bubble (and the persisted label) read as the answer, not as the envelope the agent gets.
  expect(opts.displayText).toBe('Enviar · subject: Vision · minutes: 37')
  expect(retryOpts).toMatchObject({
    sessionId: 'runtime',
    storedSessionId: 'session',
    submission_id: opts.submission_id,
    displayText: opts.displayText
  })
  card.unmount()
  card = mount()
  await waitFor(() => expect(card.getByRole('button').matches(':disabled')).toBe(true))
  expect(submit).toHaveBeenCalledTimes(2)
})
