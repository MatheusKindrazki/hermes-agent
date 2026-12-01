import { useAuiState, useThreadRuntime } from '@assistant-ui/react'
import { useStore } from '@nanostores/react'
import { useContext, useLayoutEffect, useRef } from 'react'

import { ReplySubmitContext, useSessionView } from '@/app/chat/session-view'

import { parseReply } from './a2ui-input'
import { renderSurface } from './a2ui-surface'

export default function A2uiReply({ text }: { text: string }) {
  const thread = useThreadRuntime()
  const messageId = useAuiState(s => s.message.id)
  const view = useSessionView()
  const submit = useContext(ReplySubmitContext)
  const owner = useStore(view.$runtimeId)
  const stored = useStore(view.$storedId)
  const host = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    let pending = false
    const [message] = parseReply(text, 'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json')

    const element = renderSurface(message.createSurface, action => {
      if (pending || !submit || !(owner || stored) || owner !== view.$runtimeId.get() ||
          stored !== view.$storedId.get() || view.$busy.get() || thread.getState().messages.at(-1)?.id !== messageId) {return}

      pending = true
      const label = element.querySelector<HTMLButtonElement>('button:focus')?.textContent
      void Promise.resolve(submit(JSON.stringify({ version: '1.0', action }), {
        sessionId: owner, storedSessionId: stored, attachments: [], displayText: label || undefined
      })).finally(() => { pending = false })
    })

    host.current?.replaceChildren(element)

    return () => element.remove()
  }, [messageId, owner, stored, submit, text, thread, view])

  return <div ref={host} />
}
