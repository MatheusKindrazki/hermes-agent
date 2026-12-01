import { parseReply } from './a2ui-input'
import { A2uiSurface } from '@a2ui/react'
import { MessageProcessor } from '@a2ui/web_core'
import { basicCatalog } from '@a2ui/web_core/catalogs/basic/v1'
import { useAuiState, useThreadRuntime } from '@assistant-ui/react'
import { useMemo } from 'react'
import { useSessionView } from '@/app/chat/session-view'

export default function A2uiReply({ text }: { text: string }) {
  const thread = useThreadRuntime()
  const messageId = useAuiState(s => s.message.id)
  const view = useSessionView()
  const surfaces = useMemo(() => {
    const messages = parseReply(text, basicCatalog.id)
    const owner = view.$runtimeId.get()
    const processor = new MessageProcessor([basicCatalog], action => {
      const latest = thread.getState().messages.at(-1)
      if (owner && view.$runtimeId.get() === owner && !view.$busy.get() && latest?.id === messageId) {
        thread.append(JSON.stringify({ version: '1.0', action }))
      }
    }, { validationConfig: {} })
    processor.processMessages(messages)
    return Array.from(processor.model.surfacesMap.values())
  }, [text, thread, view, messageId])
  return <>{surfaces.map(surface => <A2uiSurface key={surface.id} surface={surface} />)}</>
}
