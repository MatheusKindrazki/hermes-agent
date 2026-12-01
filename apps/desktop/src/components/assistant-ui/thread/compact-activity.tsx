import { MessagePrimitive, useAuiState } from '@assistant-ui/react'
import { useStore } from '@nanostores/react'
import { useState } from 'react'

import { useI18n } from '@/i18n'
import { toolLabels } from '@/lib/connector-tools'
import { isCardTool, isFileEditTool, isSilentTool } from '@/lib/tool-render-class'
import { $interfaceMode } from '@/store/interface-mode'
import { $reasoningCollapsedByDefault, $showReasoning } from '@/store/reasoning-disclosure'
import { $showToolActivity } from '@/store/tool-activity'

import { setThemeCall } from '../theme-picker/args'
import { parseMaybeObject, toolCallFailed } from '../tool/fallback-model'

import { deliveryTargetFromCommand } from './agent-delivery'
import { MESSAGE_PARTS_COMPONENTS } from './message-parts'
import { TimelineTimestamp } from './timeline-timestamp'

function ActivityTime({ first, last }: { first: number; last: number }) {
  const start = useAuiState(s => (s.message.parts[first] as { timestamp?: number } | undefined)?.timestamp)
  const end = useAuiState(s => (s.message.parts[last] as { completedAt?: number } | undefined)?.completedAt)

  return <TimelineTimestamp completedAt={end} timestamp={start} />
}

const standard = <MessagePrimitive.Parts components={MESSAGE_PARTS_COMPONENTS} />

function CompactParts() {
  const reasoning = useStore($showReasoning)
  const tools = useStore($showToolActivity)
  const { locale, t } = useI18n()
  const [open, setOpen] = useState(false)
  const running = useAuiState(s => s.message.status?.type === 'running')

  // Return a primitive so text deltas do not re-render the disclosure.
  const layout = useAuiState(s =>
    s.message.parts
      .map(part => {
        if (part.type === 'reasoning') {
          return reasoning && part.text.trim() ? 'a' : '-'
        }

        if (part.type !== 'tool-call') {
          return part.type === 'text' ? 'p' : 'm'
        }

        const name = part.toolName
        const exitCode = parseMaybeObject(part.result).exit_code

        // Simple mode shows the deliverable (prose, a surface, a preview); a routine file write is
        // scaffolding here and folds into the activity. Its failures and exit codes still stay put below.
        if (
          (isCardTool(name) && !isFileEditTool(name)) ||
          part.status?.type === 'requires-action' ||
          toolCallFailed(part) ||
          (typeof exitCode === 'number' && exitCode !== 0) ||
          setThemeCall(name, part.args) ||
          toolLabels(part.args).length ||
          (name === 'terminal' && typeof part.args.command === 'string' && deliveryTargetFromCommand(part.args.command))
        ) {
          return 'p'
        }

        return tools && !isSilentTool(name) ? 'a' : '-'
      })
      .join('')
  )

  if (!layout.includes('a') || layout.includes('m')) {
    return standard
  }

  const indices = Array.from(layout, (kind, index) => (kind === 'a' ? index : -1)).filter(index => index >= 0)

  const renderPart = (index: number) => (
    <MessagePrimitive.PartByIndex components={MESSAGE_PARTS_COMPONENTS} index={index} key={index} />
  )

  const pt = locale.startsWith('pt')

  const label = running
    ? pt
      ? 'Pensando…'
      : t.assistant.thread.thinking
    : pt
      ? 'Atividade'
      : t.assistant.thread.thought

  return Array.from(layout, (kind, index) => {
    if (kind === 'p') {
      return renderPart(index)
    }

    if (index !== indices[0]) {
      return null
    }

    return (
      <div className="min-w-0" data-slot="compact-activity" key={index}>
        <button
          aria-expanded={open}
          className="flex min-h-6 items-center gap-1.5 rounded text-xs text-muted-foreground hover:text-foreground"
          onClick={() => setOpen(value => !value)}
          type="button"
        >
          <span className={running ? 'shimmer' : undefined}>{label}</span>
          <ActivityTime first={index} last={indices[indices.length - 1]} />
          <span aria-hidden>{open ? '⌄' : '›'}</span>
        </button>
        {open && <div className="my-1 grid gap-1 border-s ps-3">{indices.map(renderPart)}</div>}
      </div>
    )
  })
}

export function AssistantParts() {
  const simple = useStore($interfaceMode) === 'simple'
  const compact = useStore($reasoningCollapsedByDefault)

  return simple && compact ? <CompactParts /> : standard
}
