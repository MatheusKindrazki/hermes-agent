import { JsonRpcGatewayError } from '@hermes/shared'
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { en } from '@/i18n/en'
import { createClientSessionState } from '@/lib/chat-runtime'
import { $activeGatewayProfile } from '@/store/profile'
import { $connection, $sessions } from '@/store/session'
import { $sessionStates } from '@/store/session-states'

import { resetDisplayTextProbes } from './display-text-support'
import { useSubmitPrompt } from './submit'
import type { GatewayRequest } from './utils'

vi.mock('@/store/gateway', async original => ({
  ...(await original<Record<string, unknown>>()),
  retainGatewayForSessionTurn: vi.fn(async () => () => undefined)
}))

beforeEach(() => {
  window.localStorage.clear()
  resetDisplayTextProbes()
  $sessions.set([])
  $sessionStates.set({})
  $connection.set(null)
  $activeGatewayProfile.set('default')
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

type ClientSessionState = ReturnType<typeof createClientSessionState>
type Params = Record<string, unknown> | undefined

// What a card reply sends: the agent reads the envelope, the person reads the label.
const ENVELOPE = JSON.stringify({
  version: '1.0',
  action: {
    name: 'confirmar',
    surfaceId: 'teste-largura',
    sourceComponentId: 'btn',
    timestamp: '2026-12-01T14:39:28.866Z',
    context: { Assunto: 'Aurora 731', Minutos: '37' }
  },
  replyTo: 'card'
})

const LABEL = 'Confirmar teste · Assunto: Aurora 731 · Minutos: 37'

const admitted = (params: Params) =>
  ({ status: 'started', session_id: 'runtime-a', submission_id: params?.submission_id }) as never

const submits = (requestGateway: ReturnType<typeof vi.fn>) =>
  requestGateway.mock.calls.filter(([method]) => method === 'prompt.submit').map(([, params]) => params as Params)

// One hook per send: an admitted turn leaves its session busy, so a second send from the same hook
// would be queued instead of submitted.
function harness(requestGateway: ReturnType<typeof vi.fn>) {
  let state: ClientSessionState = createClientSessionState()

  const deps = {
    activeSessionIdRef: { current: 'runtime-a' as string | null },
    selectedStoredSessionIdRef: { current: 'stored-a' as string | null },
    busyRef: { current: false },
    copy: en.desktop,
    createBackendSessionForSend: vi.fn(async () => null),
    getRoutedStoredSessionId: () => null,
    getRuntimeIdForStoredSession: () => 'runtime-a',
    getRouteToken: () => 'same-route',
    requestGateway: requestGateway as unknown as GatewayRequest,
    runtimeIdByStoredSessionIdRef: { current: new Map([['stored-a', 'runtime-a']]) },
    resumeStoredSession: vi.fn(),
    syncAttachmentsForSubmit: vi.fn(async (sessionId: string) => ({ sessionId, attachments: [] })),
    updateSessionState: vi.fn((_sid: string, updater: (s: ClientSessionState) => ClientSessionState) => {
      state = updater(state)

      return state
    })
  }

  const { result } = renderHook(() => useSubmitPrompt(deps as never))

  return {
    send: async (text: string, options: Record<string, unknown>) => {
      let outcome: boolean | undefined
      await act(async () => {
        outcome = await result.current(text, options)
      })

      return outcome
    },
    state: () => state
  }
}

it('sends the readable label as display_text with a card reply, capped at the gateway limit, and none for a typed send', async () => {
  const requestGateway = vi.fn(async (_method: string, params?: Params) => admitted(params))

  expect(await harness(requestGateway).send(ENVELOPE, { submission_id: 'reply-1', displayText: LABEL })).toBe(true)
  expect(submits(requestGateway)[0]).toMatchObject({ text: ENVELOPE, submission_id: 'reply-1', display_text: LABEL })

  expect(await harness(requestGateway).send(ENVELOPE, { submission_id: 'reply-2', displayText: ' ' + 'x'.repeat(300) })).toBe(true)
  expect(submits(requestGateway)[1]?.display_text).toBe('x'.repeat(240))

  expect(await harness(requestGateway).send('hello', { submission_id: 'typed-1' })).toBe(true)
  expect(submits(requestGateway)[2]).toMatchObject({ text: 'hello', submission_id: 'typed-1' })
  expect(submits(requestGateway)[2]).not.toHaveProperty('display_text')
})

// Both gateway routes validate params before any handler runs, so a release older than
// `display_text` refuses the key pre-admission: the legacy route with 4000
// (tui_gateway/rpc_dispatch.py → contracts/registry.validate_params), the canonical owner with
// 4001 invalid_params naming the key (gateway/session_controls.py). Nothing was admitted.
it.each([
  ['the legacy route (4000)', new JsonRpcGatewayError('invalid params for prompt.submit: display_text: Extra inputs are not permitted', { code: 4000 })],
  [
    'the canonical owner (4001 invalid_params)',
    new JsonRpcGatewayError('invalid_params', { code: 4001, data: { reason: 'invalid_params', fields: ['display_text'] } })
  ]
])('resends the same submission once without the label when %s refuses display_text, then skips it for that gateway', async (_route, refusal) => {
  const requestGateway = vi.fn(async (method: string, params?: Params) => {
    if (method === 'prompt.submit' && params && 'display_text' in params) {
      throw refusal
    }

    return admitted(params)
  })

  const first = harness(requestGateway)
  expect(await first.send(ENVELOPE, { submission_id: 'reply-3', displayText: LABEL })).toBe(true)

  const sent = submits(requestGateway)
  expect(sent).toHaveLength(2)
  expect(sent[0]).toMatchObject({ submission_id: 'reply-3', display_text: LABEL })
  const { display_text: _label, ...everythingElse } = sent[0]!
  expect(sent[1]).toEqual(everythingElse)
  expect(first.state().messages.some(message => message.error)).toBe(false)

  // The probe is remembered: the next send to this gateway never carries the key.
  expect(await harness(requestGateway).send(ENVELOPE, { submission_id: 'reply-4', displayText: LABEL })).toBe(true)
  expect(submits(requestGateway)).toHaveLength(3)
  expect(submits(requestGateway)[2]).toMatchObject({ submission_id: 'reply-4', text: ENVELOPE })
  expect(submits(requestGateway)[2]).not.toHaveProperty('display_text')
})

it('does not strip the label for a refusal that is not about the params', async () => {
  const requestGateway = vi.fn(async (method: string) => {
    if (method === 'prompt.submit') {
      throw new JsonRpcGatewayError('backend is retiring; reconnect to continue', { code: 5035 })
    }

    return {} as never
  })

  await harness(requestGateway).send(ENVELOPE, { submission_id: 'reply-5', displayText: LABEL })

  expect(submits(requestGateway)).toHaveLength(1)
  expect(submits(requestGateway)[0]).toMatchObject({ display_text: LABEL })
})

// The legacy route answers the SAME 4000 for `submission_id` on a backend that predates it; the
// desktop then resends identityless (source_event_id). That refusal is not about the label, so the
// label rides the resend and the gateway is not remembered as lacking display_text (measured
// 2026-12-01: the Mac mini gateway refused submission_id on every send, and the first match
// dropped the label from every later card reply of the session).
it('keeps the label through the submission_id legacy resend and keeps sending it afterwards', async () => {
  const requestGateway = vi.fn(async (method: string, params?: Params) => {
    if (method === 'prompt.submit' && params && 'submission_id' in params) {
      throw new JsonRpcGatewayError(
        'invalid params for prompt.submit: submission_id: Extra inputs are not permitted — the client and the Hermes backend are out of sync (different versions); run `hermes update` and restart both',
        { code: 4000 }
      )
    }

    return admitted(params)
  })

  expect(await harness(requestGateway).send(ENVELOPE, { submission_id: 'reply-6', displayText: LABEL })).toBe(true)
  const sent = submits(requestGateway)
  expect(sent).toHaveLength(2)
  expect(sent[0]).toMatchObject({ submission_id: 'reply-6', display_text: LABEL })
  expect(sent[1]).toMatchObject({ source_event_id: 'reply-6', display_text: LABEL })
  expect(sent[1]).not.toHaveProperty('submission_id')

  expect(await harness(requestGateway).send(ENVELOPE, { submission_id: 'reply-7', displayText: LABEL })).toBe(true)
  expect(submits(requestGateway)).toHaveLength(4)
  expect(submits(requestGateway)[3]).toMatchObject({ source_event_id: 'reply-7', display_text: LABEL })
})
