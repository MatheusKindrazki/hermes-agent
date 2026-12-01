import { useAuiState, useThreadRuntime } from '@assistant-ui/react'
import { randomUuid } from '@hermes/shared'
import { useStore } from '@nanostores/react'
import { useContext, useLayoutEffect, useRef } from 'react'

import { ReplySubmitContext, useSessionView } from '@/app/chat/session-view'

import { parseReply } from './a2ui-input'
import { summarizeA2uiAction } from './a2ui-summary'
import { renderSurface, type SurfaceAction } from './a2ui-surface'

interface Attempt {
  id: string
  payload: string
  label: string
  accepted: boolean
}

export default function A2uiReply({ text }: { text: string }) {
  const thread = useThreadRuntime()
  const messageId = useAuiState(s => s.message.id)
  const view = useSessionView()
  const submit = useContext(ReplySubmitContext)
  const owner = useStore(view.$runtimeId)
  const stored = useStore(view.$storedId)
  const host = useRef<HTMLDivElement>(null)
  const currentSubmit = useRef(submit)
  useLayoutEffect(() => {
    currentSubmit.current = submit
  }, [submit])

  useLayoutEffect(() => {
    const [message] = parseReply(text, 'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json')
    const surface = message.createSurface
    const key = 'kindra.a2ui.reply.v1.' + JSON.stringify([stored || owner, messageId, surface.surfaceId])
    const read = (): Attempt | null => JSON.parse(localStorage.getItem(key) || 'null')
    const controls = document.createElement('fieldset')
    controls.className = 'w-full min-w-0'
    const status = document.createElement('small')
    status.setAttribute('role', 'status')

    const refresh = () => {
      const attempt = read()
      controls.disabled = Boolean(attempt?.accepted)
      status.textContent = attempt?.accepted
        ? 'Resposta recebida'
        : attempt
          ? 'Envio sem confirmação. Clique para reenviar a mesma resposta.'
          : 'Aguardando sua resposta'

      for (const input of controls.querySelectorAll('input')) {input.readOnly = Boolean(attempt)}
    }

    async function send(action: SurfaceAction, buttonLabel: string) {
      if (controls.disabled) {return}
      controls.disabled = true

      try {
        await navigator.locks.request(key, async () => {
          const prior = read()

          if (prior?.accepted) {
            refresh()

            return
          }

          const deliver = currentSubmit.current

          if (
            !deliver ||
            !(stored || owner) ||
            stored !== view.$storedId.get() ||
            owner !== view.$runtimeId.get() ||
            !thread.getState().messages.some(m => m.id === messageId) ||
            view.$busy.get()
          ) {
            status.textContent = 'Aguarde a conversa ficar disponível e tente de novo.'

            return
          }

          // Retry the exact admitted operation even after a lost acknowledgement or a remount.
          const attempt = prior ?? {
            id: randomUuid(),
            accepted: false,
            label: summarizeA2uiAction(surface, action, buttonLabel),
            payload: JSON.stringify({ version: '1.0', action, replyTo: messageId })
          }

          localStorage.setItem(key, JSON.stringify(attempt))
          status.textContent = 'Enviando resposta…'
          await deliver(attempt.payload, {
            sessionId: owner,
            storedSessionId: stored,
            attachments: [],
            displayText: attempt.label,
            submission_id: attempt.id,
            sourceEventId: attempt.id,
            onAccepted: () => {
              localStorage.setItem(key, JSON.stringify({ ...attempt, accepted: true, payload: '' }))
              window.dispatchEvent(new Event(key))
            }
          })

          if (!read()?.accepted) {status.textContent = 'Envio sem confirmação. Clique para reenviar a mesma resposta.'}
        })
      } catch {
        status.textContent = 'Envio sem confirmação. Clique para tentar novamente.'
      } finally {
        controls.disabled = Boolean(read()?.accepted)
      }
    }

    const draftKey = key + '.draft'
    const drafts = JSON.parse(localStorage.getItem(draftKey) || '{}') as Record<string, string>

    const element = renderSurface(
      { ...surface, dataModel: { ...surface.dataModel, ...drafts } },
      (action, buttonLabel) => {
        void send(action, buttonLabel)
      },
      (field, value) => {
        drafts[field] = value
        localStorage.setItem(draftKey, JSON.stringify(drafts))
      }
    )

    controls.append(element)
    const interactive = Boolean(element.querySelector('button'))
    host.current?.replaceChildren(controls, ...(interactive ? [status] : []))
    refresh()

    const onStorage = (event: StorageEvent) => {
      if (event.key === key) {refresh()}
    }

    window.addEventListener('storage', onStorage)
    window.addEventListener(key, refresh)

    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener(key, refresh)
      controls.remove()
      status.remove()
    }
  }, [messageId, owner, stored, text, thread, view])

  // The slot lets styles.css keep this surface at the message width under prose-pill skins.
  return <div className="w-full min-w-0" data-slot="kindra-a2ui-surface" ref={host} />
}
