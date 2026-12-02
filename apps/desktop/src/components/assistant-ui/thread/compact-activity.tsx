import { MessagePrimitive, type PartState, type ToolCallMessagePart, useAuiState } from '@assistant-ui/react'
import { useStore } from '@nanostores/react'
import { useState } from 'react'

import { type Translations, useI18n } from '@/i18n'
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

type ToolPart = Pick<ToolCallMessagePart, 'args' | 'isError' | 'result' | 'toolName'> & { status?: { type: string } }

/** A call whose surface IS the point and has to stay where it happened: a card the person reads or
 *  answers, a pending approval, the theme picker, a message handed to another agent. */
function keepsItsPlace(part: ToolPart): boolean {
  const name = part.toolName

  return (
    (isCardTool(name) && !isFileEditTool(name)) ||
    part.status?.type === 'requires-action' ||
    setThemeCall(name, part.args) !== null ||
    (name === 'terminal' && typeof part.args.command === 'string' && deliveryTargetFromCommand(part.args.command) !== null)
  )
}

/** Same reading as message-parts' `failedCallNeedsUser`: the gateway reports a failure inside
 *  `result`, and a terminal run reports it by exit code. */
function toolPartFailed(part: ToolPart): boolean {
  const exitCode = parseMaybeObject(part.result).exit_code

  return toolCallFailed(part) || (typeof exitCode === 'number' && exitCode !== 0)
}

/**
 * One character per part — 'p' renders in place, 'a' folds into the activity disclosure, '-' is
 * dropped, 'm' is a part this layout does not handle — then `|` and how many folded calls failed.
 * A single string, so text deltas never re-render the disclosure.
 */
export function compactLayout(parts: readonly PartState[], reasoning: boolean, tools: boolean): string {
  let failed = 0

  const layout = parts.map(part => {
    if (part.type === 'reasoning') {
      return reasoning && part.text.trim() ? 'a' : '-'
    }

    if (part.type !== 'tool-call') {
      return part.type === 'text' ? 'p' : 'm'
    }

    if (keepsItsPlace(part)) {
      return 'p'
    }

    // WHY: Simple mode shows the deliverable (prose, a card, a preview). Everything that produced
    // it — labelled tool_search/connector calls, file writes, commands, even the ones that failed —
    // is one discreet line; a failure adds a count to that line instead of a red row in the reply.
    const failure = toolPartFailed(part)

    if (!failure && (!tools || isSilentTool(part.toolName))) {
      return '-'
    }

    if (failure) {
      failed += 1
    }

    return 'a'
  })

  return `${layout.join('')}|${failed}`
}

function activityLabel(copy: Translations['assistant']['thread'], pt: boolean, running: boolean, failed: number) {
  if (running) {
    return pt ? 'Pensando…' : copy.thinking
  }

  const base = pt ? 'Atividade' : copy.thought

  if (failed === 0) {
    return base
  }

  return `${base} · ${pt ? `${failed} ${failed === 1 ? 'erro' : 'erros'}` : copy.activityErrors(failed)}`
}

function CompactParts() {
  const reasoning = useStore($showReasoning)
  const tools = useStore($showToolActivity)
  const { locale, t } = useI18n()
  const [open, setOpen] = useState(false)
  const running = useAuiState(s => s.message.status?.type === 'running')

  // Return a primitive so text deltas do not re-render the disclosure.
  const [layout, failed] = useAuiState(s => compactLayout(s.message.parts, reasoning, tools)).split('|')

  if (!layout.includes('a') || layout.includes('m')) {
    return standard
  }

  const indices = Array.from(layout, (kind, index) => (kind === 'a' ? index : -1)).filter(index => index >= 0)

  const renderPart = (index: number) => (
    <MessagePrimitive.PartByIndex components={MESSAGE_PARTS_COMPONENTS} index={index} key={index} />
  )

  const label = activityLabel(t.assistant.thread, locale.startsWith('pt'), running, Number(failed))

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
