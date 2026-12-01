import { useAuiState, useThreadRuntime } from '@assistant-ui/react'
import { useLayoutEffect, useRef } from 'react'
import { useSessionView } from '@/app/chat/session-view'
import { parseReply } from './a2ui-input'
import { renderSurface } from './a2ui-surface'

export default function A2uiReply({ text }: { text: string }) {
  const thread = useThreadRuntime()
  const messageId = useAuiState(s => s.message.id)
  const view = useSessionView()
  const host = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const owner = view.$runtimeId.get()
    const [message] = parseReply(text, 'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json')
    const element = renderSurface(message.createSurface, action => {
      if (owner && owner === view.$runtimeId.get() && !view.$busy.get() && thread.getState().messages.at(-1)?.id === messageId) {
        thread.append(JSON.stringify({ version: '1.0', action }))
      }
    })
    host.current?.replaceChildren(element)
    return () => element.remove()
  }, [messageId, text, thread, view])
  return <div ref={host} />
}
