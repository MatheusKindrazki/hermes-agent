import { type ThreadMessage } from '@assistant-ui/react'
import type { GatewayEvent } from '@hermes/shared'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { renderMessageStream } from '@/app/session/hooks/use-message-stream/test-harness'
import { stubThreadEnvironment, stubThreadViewportSize, ThreadRuntime } from '@/components/assistant-ui/test-utils'
import { Thread } from '@/components/assistant-ui/thread'
import { toRuntimeMessage } from '@/lib/chat-runtime'
import { setInterfaceMode } from '@/store/interface-mode'
import { clearAllPrompts, setApprovalRequest } from '@/store/prompts'
import { setShowReasoningFromConfig } from '@/store/reasoning-disclosure'
import { $activeSessionId } from '@/store/session'
import { setShowToolActivityFromConfig } from '@/store/tool-activity'

stubThreadEnvironment()
stubThreadViewportSize()

const SID = 'sess-1'
const createdAt = new Date('2026-06-03T00:00:00.000Z')

function answerOnlyMessage(): ThreadMessage {
  return {
    id: 'assistant-answer-only',
    role: 'assistant',
    content: [
      {
        type: 'reasoning',
        text: 'hidden chain of thought',
        timestamp: createdAt.getTime() / 1000 + 1,
        completedAt: createdAt.getTime() / 1000 + 2
      },
      {
        type: 'tool-call',
        toolCallId: 'read-1',
        toolName: 'read_file',
        args: { path: '/repo/src/status.tsx' },
        argsText: JSON.stringify({ path: '/repo/src/status.tsx' }),
        result: { content: 'export const Status = () => null' }
      },
      {
        type: 'tool-call',
        toolCallId: 'search-1',
        toolName: 'search_files',
        args: { query: 'toolRuns' },
        argsText: JSON.stringify({ query: 'toolRuns' }),
        result: { matches: [] }
      },
      {
        type: 'tool-call',
        toolCallId: 'fail-1',
        toolName: 'terminal',
        args: { command: 'deploy' },
        argsText: JSON.stringify({ command: 'deploy' }),
        isError: true,
        result: { error: 'disk full, act now' }
      },
      {
        type: 'text',
        text: 'final answer only'
      }
    ],
    status: { type: 'complete', reason: 'stop' },
    createdAt,
    metadata: {
      unstable_state: null,
      unstable_annotations: [],
      unstable_data: [],
      steps: [],
      custom: {}
    }
  } as unknown as ThreadMessage
}

function Harness() {
  return (
    <ThreadRuntime messages={[answerOnlyMessage()]}>
      <Thread />
    </ThreadRuntime>
  )
}

// Drive the gateway's own tool.complete event through the message stream (the
// store Desktop renders from), then render what it produced. With
// display.tool_progress off the gateway suppresses tool.start, so the completion arrives on its own, and its failure
// sits inside `result`: nothing hand-sets isError on the part.
function completionHarness(payload: Record<string, unknown>) {
  const stream = renderMessageStream(SID)

  const send = (type: GatewayEvent['type'], body: Record<string, unknown> = {}) =>
    act(() => stream.handleEvent({ payload: body, session_id: SID, type }))

  send('message.start')
  send('tool.complete', payload)
  send('message.complete', { text: 'done' })

  return (
    <ThreadRuntime messages={stream.state(SID).messages.map(toRuntimeMessage)}>
      <Thread />
    </ThreadRuntime>
  )
}

// Kindra ships Simple mode: a failed call the tool-feed gate keeps is not a red row above the
// reply but a counted error on the one activity line, with the row itself behind that line.
async function expectFoldedFailure(container: HTMLElement) {
  expect(container.querySelectorAll('[data-tool-row]')).toHaveLength(0)
  const toggle = container.querySelector<HTMLButtonElement>('[data-slot="compact-activity"] button[aria-expanded]')
  expect(toggle?.textContent).toMatch(/^Thought · 1 error/)
  fireEvent.click(toggle!)
  await waitFor(() => expect(container.querySelectorAll('[data-tool-row]')).toHaveLength(1))
}

beforeEach(() => {
  clearAllPrompts()
  $activeSessionId.set(SID)
  setShowReasoningFromConfig(true)
  setShowToolActivityFromConfig(undefined)
})

afterEach(() => {
  cleanup()
  clearAllPrompts()
  $activeSessionId.set(null)
  setInterfaceMode('simple')
  setShowReasoningFromConfig(true)
  setShowToolActivityFromConfig(undefined)
})

describe('tool feed visibility policy', () => {
  it('answer-only (both switches off) hides reasoning and non-essential tool chrome', async () => {
    setShowReasoningFromConfig(false)
    setShowToolActivityFromConfig('off')
    setApprovalRequest({ command: 'rm -rf /tmp/x', description: 'dangerous command', sessionId: SID })

    const { container } = render(<Harness />)

    expect(await screen.findByText('final answer only')).toBeTruthy()
    expect(container.querySelector('[data-slot="aui_thinking-disclosure"]')).toBeNull()
    expect(container.querySelector('[data-tool-summary]')).toBeNull()
    expect(screen.getByRole('button', { name: /Run/ })).toBeTruthy()
    // The read and the search are gone for good; the failure is the only thing the line holds.
    await expectFoldedFailure(container)
  })

  it('keeps the execution flow while reasoning stays hidden', async () => {
    // Regression for #121524: hiding reasoning hid every tool row. A missing
    // display.tool_progress means on, whatever show_reasoning says. Advanced mode keeps the
    // rows in place; Simple mode folds them behind the activity line (next test).
    setInterfaceMode('advanced')
    setShowReasoningFromConfig(false)

    const { container } = render(<Harness />)

    expect(await screen.findByText('final answer only')).toBeTruthy()
    expect(container.querySelector('[data-slot="aui_thinking-disclosure"]')).toBeNull()
    expect(await screen.findByText(/Explored 2 files/)).toBeTruthy()
    // The run scaffold is the visible flow here; the suppressed case above pins
    // its absence via the same marker.
    expect(container.querySelector('[data-tool-summary]')).not.toBeNull()
  })

  it('folds the execution flow behind the activity line in Simple mode, still reachable', async () => {
    setShowReasoningFromConfig(false)

    const { container } = render(<Harness />)

    expect(await screen.findByText('final answer only')).toBeTruthy()
    expect(container.querySelectorAll('[data-tool-row]')).toHaveLength(0)
    const toggle = container.querySelector<HTMLButtonElement>('[data-slot="compact-activity"] button[aria-expanded]')
    expect(toggle?.textContent).toMatch(/1 error/)
    fireEvent.click(toggle!)
    // The rows come back one by one behind the line, without the grouped summary.
    await waitFor(() => expect(container.querySelectorAll('[data-tool-row]').length).toBeGreaterThan(1))
  })

  it('still shows tool chrome when reasoning blocks are on', async () => {
    setInterfaceMode('advanced')
    const { container } = render(<Harness />)

    expect(await screen.findByText(/Explored 2 files/)).toBeTruthy()
    expect(container.querySelector('[data-slot="aui_thinking-disclosure"]')).not.toBeNull()
  })

  it('silences the feed on an explicit off while reasoning blocks stay on', async () => {
    setInterfaceMode('advanced')
    setShowToolActivityFromConfig('off')

    const { container } = render(<Harness />)

    expect(await screen.findByText('final answer only')).toBeTruthy()
    expect(container.querySelector('[data-slot="aui_thinking-disclosure"]')).not.toBeNull()
    expect(container.querySelectorAll('[data-tool-row]')).toHaveLength(1)
  })

  it('keeps a failed call whose error sits inside result, from a real tool.complete payload', async () => {
    // The gateway's tool.complete never sets a top-level error: a read_file
    // failure rides inside result. The tool-feed gate must still keep it.
    setShowReasoningFromConfig(false)
    setShowToolActivityFromConfig('off')

    const { container } = render(
      completionHarness({
        name: 'read_file',
        tool_id: 'read-fail-1',
        args: { path: '/repo/src/status.tsx' },
        result: { error: 'disk full, act now' }
      })
    )

    expect(await screen.findByText('done')).toBeTruthy()
    await expectFoldedFailure(container)
  })

  it('keeps a failed terminal call with a non-zero exit_code, from a real tool.complete payload', async () => {
    setShowReasoningFromConfig(false)
    setShowToolActivityFromConfig('off')

    const { container } = render(
      completionHarness({
        name: 'terminal',
        tool_id: 'term-fail-1',
        args: { command: 'deploy' },
        result: { output: 'Error: deploy failed', exit_code: 1, error: null }
      })
    )

    expect(await screen.findByText('done')).toBeTruthy()
    await expectFoldedFailure(container)
  })

  it('keeps a call that reports success: false, from a real tool.complete payload', async () => {
    setShowReasoningFromConfig(false)
    setShowToolActivityFromConfig('off')

    const { container } = render(
      completionHarness({
        // Not a card tool: file edits stay visible anyway, so they can't prove the failure path.
        name: 'web_extract',
        tool_id: 'extract-fail-1',
        args: { urls: ['https://example.test'] },
        result: { success: false }
      })
    )

    expect(await screen.findByText('done')).toBeTruthy()
    await expectFoldedFailure(container)
  })

  it('still hides a successful call driven through the same tool.complete mapping', async () => {
    setShowReasoningFromConfig(false)
    setShowToolActivityFromConfig('off')

    const { container } = render(
      completionHarness({
        name: 'read_file',
        tool_id: 'read-ok-1',
        args: { path: '/repo/src/status.tsx' },
        result: { content: 'export const Status = () => null' }
      })
    )

    expect(await screen.findByText('done')).toBeTruthy()
    expect(container.querySelectorAll('[data-tool-row]')).toHaveLength(0)
  })
})
