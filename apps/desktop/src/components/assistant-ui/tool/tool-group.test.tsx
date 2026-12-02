import { type ThreadMessage } from '@assistant-ui/react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest'

import { $displayTimestamps } from '@/store/display-timestamps'
import { $interfaceMode } from '@/store/interface-mode'
import { clearAllPrompts, setApprovalRequest } from '@/store/prompts'
import { $activeSessionId } from '@/store/session'
import { clearDismissedToolRows } from '@/store/tool-dismiss'
import { $toolDisclosureStates } from '@/store/tool-view'

import { stubThreadEnvironment, stubThreadViewportSize, ThreadRuntime } from '../test-utils'
import { Thread } from '../thread'
import { formatTimelineRange } from '../thread/timestamp'

// Timeline timestamps render only when `display.timestamps` is enabled.
$displayTimestamps.set(true)

// Tool runs retain their own disclosure behavior. Approvals belong to a
// persistent transcript host outside those runs, so collapsing or mounting a
// tool row cannot hide or relocate the decision.

const createdAt = new Date('2026-06-03T00:00:00.000Z')

const resizeObservers = new Set<TestResizeObserver>()

// This suite drives resizes by hand, so it needs observers it can reach.
class TestResizeObserver {
  private target: Element | null = null

  constructor(private readonly callback: ResizeObserverCallback) {
    resizeObservers.add(this)
  }

  observe(target: Element) {
    this.target = target
  }

  unobserve() {}

  disconnect() {
    resizeObservers.delete(this)
  }
}

stubThreadEnvironment()
stubThreadViewportSize()
vi.stubGlobal('ResizeObserver', TestResizeObserver)

// A running assistant message with two tools: a completed read_file plus a
// pending terminal (no result), rendered as a flat two-row list.
function groupedPendingMessage(): ThreadMessage {
  return {
    id: 'assistant-group-1',
    role: 'assistant',
    content: [
      {
        type: 'tool-call',
        toolCallId: 'read-1',
        toolName: 'read_file',
        args: { path: '/etc/hosts' },
        argsText: JSON.stringify({ path: '/etc/hosts' }),
        result: { content: '127.0.0.1 localhost' }
      },
      {
        type: 'tool-call',
        toolCallId: 'term-1',
        toolName: 'terminal',
        args: { command: 'rm -rf /tmp/x' },
        argsText: JSON.stringify({ command: 'rm -rf /tmp/x' })
      }
    ],
    status: { type: 'running' },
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

function pendingOnlyMessage(): ThreadMessage {
  return {
    id: 'assistant-pending-only',
    role: 'assistant',
    content: [
      {
        type: 'tool-call',
        toolCallId: 'term-only',
        toolName: 'terminal',
        args: { command: 'sleep 10' },
        argsText: JSON.stringify({ command: 'sleep 10' })
      }
    ],
    status: { type: 'running' },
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

function completedOnlyMessage(): ThreadMessage {
  return {
    id: 'assistant-completed-only',
    role: 'assistant',
    content: [
      {
        type: 'tool-call',
        toolCallId: 'read-only',
        toolName: 'read_file',
        args: { path: '/etc/hosts' },
        argsText: JSON.stringify({ path: '/etc/hosts' }),
        timestamp: createdAt.getTime() / 1000 + 10.125,
        completedAt: createdAt.getTime() / 1000 + 12.875,
        result: { content: '127.0.0.1 localhost' }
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

// Two settled activity calls in a row, so the run earns a summary line and
// collapses behind it.
function settledRunMessage(): ThreadMessage {
  return {
    id: 'assistant-settled-run',
    role: 'assistant',
    content: [
      {
        type: 'tool-call',
        toolCallId: 'read-2',
        toolName: 'read_file',
        args: { path: '/repo/src/wiring.tsx' },
        argsText: JSON.stringify({ path: '/repo/src/wiring.tsx' }),
        timestamp: createdAt.getTime() / 1000 + 20,
        completedAt: createdAt.getTime() / 1000 + 21,
        result: { content: 'export const Wiring = () => null' }
      },
      {
        type: 'tool-call',
        toolCallId: 'term-3',
        toolName: 'terminal',
        args: { command: 'ls -la' },
        argsText: JSON.stringify({ command: 'ls -la' }),
        timestamp: createdAt.getTime() / 1000 + 22,
        completedAt: createdAt.getTime() / 1000 + 23.5,
        result: { exit_code: 0, stdout: 'wiring.tsx' }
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

// Activity, an edit, then more activity — all adjacent, so assistant-ui hands
// the whole stretch over as one group. The edit is the deliverable and has to
// survive that as its own card.
function editBetweenRunsMessage(): ThreadMessage {
  return {
    id: 'assistant-edit-between-runs',
    role: 'assistant',
    content: [
      {
        type: 'tool-call',
        toolCallId: 'read-5',
        toolName: 'read_file',
        args: { path: '/repo/src/a.ts' },
        argsText: JSON.stringify({ path: '/repo/src/a.ts' }),
        result: { content: 'a' }
      },
      {
        type: 'tool-call',
        toolCallId: 'search-3',
        toolName: 'search_files',
        args: { query: 'toolRuns' },
        argsText: JSON.stringify({ query: 'toolRuns' }),
        result: { hits: [] }
      },
      {
        type: 'tool-call',
        toolCallId: 'patch-2',
        toolName: 'patch',
        args: { path: '/repo/src/wiring.tsx' },
        argsText: JSON.stringify({ path: '/repo/src/wiring.tsx' }),
        result: { path: '/repo/src/wiring.tsx', inline_diff: '--- a\n+++ b\n+added line\n-removed line' }
      },
      {
        type: 'tool-call',
        toolCallId: 'read-6',
        toolName: 'read_file',
        args: { path: '/repo/src/b.ts' },
        argsText: JSON.stringify({ path: '/repo/src/b.ts' }),
        result: { content: 'b' }
      },
      {
        type: 'tool-call',
        toolCallId: 'term-4',
        toolName: 'terminal',
        args: { command: 'ls' },
        argsText: JSON.stringify({ command: 'ls' }),
        result: { exit_code: 0 }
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

// A finished turn that left a call without a result — interrupted, or the
// result landed elsewhere. The run is history and has to behave like it.
function abandonedRunMessage(): ThreadMessage {
  return {
    id: 'assistant-abandoned-run',
    role: 'assistant',
    content: [
      {
        type: 'tool-call',
        toolCallId: 'read-3',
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
        argsText: JSON.stringify({ query: 'toolRuns' })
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

// The gap between one sequential call finishing and the next arriving: the
// turn is still running, the run is still the tail, but for this instant every
// call has a result.
function betweenSequentialCallsMessage(): ThreadMessage {
  return {
    id: 'assistant-between-calls',
    role: 'assistant',
    content: [
      {
        type: 'tool-call',
        toolCallId: 'term-a',
        toolName: 'terminal',
        args: { command: 'sleep 2; echo alpha' },
        argsText: JSON.stringify({ command: 'sleep 2; echo alpha' }),
        result: { exit_code: 0, stdout: 'alpha' }
      },
      {
        type: 'tool-call',
        toolCallId: 'term-b',
        toolName: 'terminal',
        args: { command: 'sleep 2; echo bravo' },
        argsText: JSON.stringify({ command: 'sleep 2; echo bravo' }),
        result: { exit_code: 0, stdout: 'bravo' }
      }
    ],
    status: { type: 'running' },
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

// Still streaming, but the agent has moved past its first run and left both of
// its calls unresolved. Only the run at the tail is still live.
function movedOnMessage(): ThreadMessage {
  return {
    id: 'assistant-moved-on',
    role: 'assistant',
    content: [
      {
        type: 'tool-call',
        toolCallId: 'read-4',
        toolName: 'read_file',
        args: { path: '/repo/src/status.tsx' },
        argsText: JSON.stringify({ path: '/repo/src/status.tsx' })
      },
      {
        type: 'tool-call',
        toolCallId: 'search-2',
        toolName: 'search_files',
        args: { query: 'toolRuns' },
        argsText: JSON.stringify({ query: 'toolRuns' })
      },
      { type: 'text', text: 'Let me read the rest of the file.' },
      {
        type: 'tool-call',
        toolCallId: 'term-2',
        toolName: 'terminal',
        args: { command: 'ls' },
        argsText: JSON.stringify({ command: 'ls' })
      }
    ],
    status: { type: 'running' },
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

const GroupHarness = ({ message }: { message: ThreadMessage }) => (
  <ThreadRuntime messages={[message]}>
    <Thread />
  </ThreadRuntime>
)

beforeEach(() => {
  $interfaceMode.set('advanced')
  clearAllPrompts()
  $activeSessionId.set('sess-1')
  $toolDisclosureStates.set({})
  clearDismissedToolRows()
})

afterEach(() => {
  cleanup()
  clearAllPrompts()
  $activeSessionId.set(null)
  clearDismissedToolRows()
})

it('keeps a live run in one disclosure in simple mode and reveals both calls on demand', async () => {
  $interfaceMode.set('simple')
  const { container } = render(<GroupHarness message={groupedPendingMessage()} />)
  const toggle = await screen.findByRole('button', { name: /^Thinking/ })
  expect(container.querySelectorAll('[data-tool-row]')).toHaveLength(0)
  fireEvent.click(toggle)
  await waitFor(() => expect(container.querySelectorAll('[data-tool-row]')).toHaveLength(2))
  fireEvent.click(toggle)
  expect(container.querySelectorAll('[data-tool-row]')).toHaveLength(0)
})

// A read, a write (a scratch HTML file for a preview) and the reply. In simple mode the write is
// scaffolding for the deliverable; only a write that went wrong is something the person must see.
function writeAmongActivityMessage(outcome: 'failed' | 'ok'): ThreadMessage {
  return {
    id: `assistant-write-${outcome}`,
    role: 'assistant',
    content: [
      {
        type: 'tool-call',
        toolCallId: 'read-w',
        toolName: 'read_file',
        args: { path: '/repo/index.html' },
        argsText: JSON.stringify({ path: '/repo/index.html' }),
        result: { content: '<html></html>' }
      },
      {
        type: 'tool-call',
        toolCallId: 'write-w',
        toolName: 'write_file',
        args: { path: '/tmp/preview.html', content: '<html></html>' },
        argsText: JSON.stringify({ path: '/tmp/preview.html' }),
        // A diff-less completed write renders nothing anywhere (fallback.tsx), so the success
        // carries its diff: the card that would otherwise sit in place is what has to fold.
        result:
          outcome === 'ok'
            ? { success: true, path: '/tmp/preview.html', inline_diff: '--- /dev/null\n+++ b/preview.html\n+<html></html>' }
            : { success: false, error: 'EACCES: permission denied, open /tmp/preview.html' }
      },
      { type: 'text', text: 'Pronto.' }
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

describe('a file write in simple mode', () => {
  const disclosure = (container: HTMLElement) =>
    container.querySelector<HTMLButtonElement>('[data-slot="compact-activity"] button[aria-expanded]')

  it('folds a successful write into the activity disclosure with the rest of the run', async () => {
    $interfaceMode.set('simple')
    const { container } = render(<GroupHarness message={writeAmongActivityMessage('ok')} />)

    await waitFor(() => expect(disclosure(container)).not.toBeNull())
    expect(container.querySelectorAll('[data-tool-row]')).toHaveLength(0)
    fireEvent.click(disclosure(container)!)
    await waitFor(() => expect(container.querySelectorAll('[data-tool-row]')).toHaveLength(2))
  })

  it('folds a failed write too and counts it on the disclosure label', async () => {
    $interfaceMode.set('simple')
    const { container } = render(<GroupHarness message={writeAmongActivityMessage('failed')} />)

    await waitFor(() => expect(disclosure(container)).not.toBeNull())
    expect(container.querySelectorAll('[data-tool-row]')).toHaveLength(0)
    expect(disclosure(container)!.textContent).toMatch(/^Thought · 1 error/)
    fireEvent.click(disclosure(container)!)
    await waitFor(() => expect(container.querySelectorAll('[data-tool-row]')).toHaveLength(2))
    expect(container.querySelector('[data-slot="compact-activity"] [data-tool-row]')).not.toBeNull()
  })
})

// What the gateway's tool_search bridge produces for "how is my agenda today": a labelled search
// for tools, a labelled connector call (that may fail) and the reply. In simple mode both calls are
// how the answer was produced, not the answer; a failure surfaces as a count on the activity line.
function labelledActivityMessage(connector: 'failed' | 'ok'): ThreadMessage {
  const searchArgs = {
    query: 'calendar',
    hermes_tool_labels: [
      { app: 'Hermes', text: 'Searching tools', kind: 'tool', name: 'tool_search', action: 'search', emoji: '' }
    ]
  }

  const callArgs = {
    calls: [{ name: 'search_calendar_events', arguments: { query: 'today' } }],
    hermes_tool_labels: [
      {
        app: 'Wispr Flow Mcp',
        text: 'search calendar events',
        kind: 'mcp',
        name: 'search_calendar_events',
        action: 'search',
        emoji: ''
      }
    ]
  }

  return {
    id: `assistant-labelled-${connector}`,
    role: 'assistant',
    content: [
      {
        type: 'tool-call',
        toolCallId: 'search-l',
        toolName: 'tool_search',
        args: searchArgs,
        argsText: JSON.stringify(searchArgs),
        result: { tools: [] }
      },
      {
        type: 'tool-call',
        toolCallId: 'call-l',
        toolName: 'tool_call',
        args: callArgs,
        argsText: JSON.stringify(callArgs),
        result: connector === 'ok' ? { results: [{ events: [] }] } : { error: 'MCP server unreachable' }
      },
      { type: 'text', text: 'Sua agenda está livre hoje.' }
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

// A question the person already answered and a command still waiting on them, around a routine
// read. Both surfaces are the point of the turn: they stay in place while the read folds.
function cardsAmongActivityMessage(): ThreadMessage {
  const questions = [{ question: 'Which deployment target?', choices: ['staging', 'production'] }]

  return {
    id: 'assistant-cards',
    role: 'assistant',
    content: [
      {
        type: 'tool-call',
        toolCallId: 'read-c',
        toolName: 'read_file',
        args: { path: '/repo/deploy.md' },
        argsText: JSON.stringify({ path: '/repo/deploy.md' }),
        result: { content: '# Deploy' }
      },
      {
        type: 'tool-call',
        toolCallId: 'clarify-c',
        toolName: 'clarify',
        args: { questions },
        argsText: JSON.stringify({ questions }),
        result: { responses: [{ question: 'Which deployment target?', user_response: 'staging' }] }
      },
      {
        type: 'tool-call',
        toolCallId: 'term-c',
        toolName: 'terminal',
        args: { command: 'deploy --target staging' },
        argsText: JSON.stringify({ command: 'deploy --target staging' })
      }
    ],
    status: { type: 'requires-action', reason: 'tool-calls' },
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

describe('routine activity in simple mode', () => {
  const disclosure = (container: HTMLElement) =>
    container.querySelector<HTMLButtonElement>('[data-slot="compact-activity"] button[aria-expanded]')

  it('folds gateway-labelled bridge calls into the disclosure instead of rows above the reply', async () => {
    $interfaceMode.set('simple')
    const { container } = render(<GroupHarness message={labelledActivityMessage('ok')} />)

    await waitFor(() => expect(disclosure(container)).not.toBeNull())
    expect(screen.queryByText('Searching tools')).toBeNull()
    expect(screen.queryByText('search calendar events')).toBeNull()
    expect(disclosure(container)!.textContent).toMatch(/^Thought/)
    expect(disclosure(container)!.textContent).not.toContain('error')
    fireEvent.click(disclosure(container)!)
    const search = await screen.findByText('Searching tools')
    expect(search.closest('[data-slot="compact-activity"]')).not.toBeNull()
    expect(screen.getByText('search calendar events').closest('[data-slot="compact-activity"]')).not.toBeNull()
  })

  it('folds a failed connector call and says so on the disclosure label', async () => {
    $interfaceMode.set('simple')
    const { container } = render(<GroupHarness message={labelledActivityMessage('failed')} />)

    await waitFor(() => expect(disclosure(container)).not.toBeNull())
    expect(container.querySelectorAll('[data-tool-row]')).toHaveLength(0)
    expect(disclosure(container)!.textContent).toMatch(/^Thought · 1 error/)
    fireEvent.click(disclosure(container)!)
    await waitFor(() => expect(container.querySelectorAll('[data-tool-row]')).toHaveLength(1))
    expect(container.querySelector('[data-tool-row]')!.textContent).toMatch(/search calendar events/i)
  })

  it('keeps a clarify card and a call awaiting the person in place while the read folds', async () => {
    $interfaceMode.set('simple')
    const { container } = render(<GroupHarness message={cardsAmongActivityMessage()} />)

    await waitFor(() => expect(disclosure(container)).not.toBeNull())
    const card = container.querySelector('[data-clarify-settled]')
    expect(card).not.toBeNull()
    expect(card!.closest('[data-slot="compact-activity"]')).toBeNull()
    expect(card!.textContent).toContain('Which deployment target?')
    const rows = container.querySelectorAll('[data-tool-row]')
    expect(rows).toHaveLength(1)
    expect(rows[0].closest('[data-slot="compact-activity"]')).toBeNull()
  })
})

describe('settled tool run', () => {
  it('collapses to a summary line naming the work', async () => {
    const { container } = render(<GroupHarness message={settledRunMessage()} />)

    expect(await screen.findByText('Explored wiring.tsx, ran 1 command')).toBeTruthy()
    expect(container.querySelectorAll('[data-tool-row]')).toHaveLength(0)
  })

  it('expands to the underlying rows when the summary is clicked', async () => {
    const { container } = render(<GroupHarness message={settledRunMessage()} />)

    fireEvent.click(await screen.findByText('Explored wiring.tsx, ran 1 command'))

    await waitFor(() => {
      expect(container.querySelectorAll('[data-tool-row]').length).toBeGreaterThan(0)
    })
  })

  it('leaves a lone tool call as its own row, with no summary above it', async () => {
    const { container } = render(<GroupHarness message={completedOnlyMessage()} />)

    await waitFor(() => {
      expect(container.querySelectorAll('[data-tool-row]').length).toBe(1)
    })
    expect(container.querySelector('[data-tool-summary]')).toBeNull()
  })
})

// A diff is what the user reviews, so it is never what gets summarized away.
// It stays on screen at the point in the turn where it happened, with the
// activity either side of it collapsing around it.
describe('a file edit among ordinary activity', () => {
  it('stays visible between the two runs it interrupted', async () => {
    const { container } = render(<GroupHarness message={editBetweenRunsMessage()} />)

    await screen.findByText('Explored 2 files')

    const shape = [...container.querySelectorAll('[data-tool-summary],[data-tool-row]')].map(node =>
      node.hasAttribute('data-tool-summary') ? 'summary' : 'row'
    )

    expect(shape).toEqual(['summary', 'row', 'summary'])
  })
})

describe('live tool run', () => {
  it('honors explicit disclosure across live updates and completion', async () => {
    const message = groupedPendingMessage()
    const { container, rerender } = render(<GroupHarness message={message} />)
    const toggle = () => container.querySelector('[data-tool-summary] button[aria-expanded]') as HTMLButtonElement

    await waitFor(() => expect(toggle()).not.toBeNull())
    fireEvent.click(toggle())
    expect(toggle().getAttribute('aria-expanded')).toBe('true')
    expect(container.querySelector('[data-tool-ticker]')).toBeNull()
    fireEvent.click(toggle())
    const row = container.querySelector('[data-tool-ticker] [data-tool-row] button[aria-expanded="false"]')
    expect(row).not.toBeNull()
    fireEvent.click(row as Element)
    await waitFor(() => expect(container.querySelector('[data-tool-ticker]')).toBeNull())

    const next = {
      ...message,
      content: [
        ...message.content,
        {
          type: 'tool-call',
          toolCallId: 'read-next',
          toolName: 'read_file',
          args: { path: '/tmp/next' },
          argsText: '{}'
        }
      ]
    } as ThreadMessage

    rerender(<GroupHarness message={next} />)
    await waitFor(() => expect(container.querySelectorAll('[data-tool-row]')).toHaveLength(3))
    rerender(<GroupHarness message={{ ...next, status: { type: 'complete', reason: 'stop' } }} />)
    await waitFor(() => expect(toggle().getAttribute('aria-expanded')).toBe('true'))
    fireEvent.click(toggle())
    expect(container.querySelectorAll('[data-tool-row]')).toHaveLength(0)
  })

  it('updates named skill summaries when identifying arguments arrive late', async () => {
    const message = groupedPendingMessage()
    const first = { ...message.content[0], toolName: 'skill_view', args: {}, result: { success: true } }

    const { container, rerender } = render(
      <GroupHarness message={{ ...message, content: [first, message.content[1]] } as ThreadMessage} />
    )

    const summary = () => container.querySelector('[data-tool-summary]')?.textContent
    await waitFor(() => expect(summary()).toContain('Loaded skill'))
    const named = { ...first, args: { name: 'research-notes' } }
    rerender(<GroupHarness message={{ ...message, content: [named, message.content[1]] } as ThreadMessage} />)
    await waitFor(() => expect(summary()).toContain('research-notes'))
  })

  // Liveness used to also require an unresolved call, which is false for the
  // instant between one sequential call finishing and the next arriving — so a
  // string of commands settled and re-opened between every one, unmounting the
  // ticker and dropping its reel back to the first row instead of scrolling.
  it('stays live in the gap between two sequential calls', async () => {
    const { container } = render(<GroupHarness message={betweenSequentialCallsMessage()} />)

    expect(await screen.findByText('Running 2 commands')).toBeTruthy()
    expect(container.querySelector('[data-tool-ticker]')).not.toBeNull()
    expect(container.querySelector('[data-tool-summary] button[aria-expanded]')).not.toBeNull()
  })

  // The ticker is a one-line window, so a row opened inside it had its output
  // sliced to that line and then ticked away by the next call. Opening a row
  // is a request to read it: the run gives up the window until it settles.
  it('drops the one-line window when a row inside it is opened', async () => {
    const { container } = render(<GroupHarness message={betweenSequentialCallsMessage()} />)

    await screen.findByText('Running 2 commands')

    const row = container.querySelector('[data-tool-ticker] [data-tool-row] button[aria-expanded="false"]')

    expect(row).not.toBeNull()

    fireEvent.click(row as Element)

    await waitFor(() => {
      expect(container.querySelector('[data-tool-ticker]')).toBeNull()
    })

    // ...and the row it opened is still on screen to be read.
    expect(container.querySelector('[data-tool-row][data-tool-open]')).not.toBeNull()
  })
})

// A run whose calls never resolved used to read as live forever, which stranded
// it in the present tense and — because a live run withholds its toggle — left
// it permanently expanded with no way to collapse it.
describe('tool run left unresolved', () => {
  it('settles with the turn rather than narrating work that stopped', async () => {
    const { container } = render(<GroupHarness message={abandonedRunMessage()} />)

    expect(await screen.findByText('Explored 2 files')).toBeTruthy()
    expect(container.querySelectorAll('[data-tool-row]')).toHaveLength(0)
    expect(container.querySelector('[data-tool-summary] button[aria-expanded]')).not.toBeNull()
  })

  it('settles once the agent moves on, even mid-turn', async () => {
    const { container } = render(<GroupHarness message={movedOnMessage()} />)

    expect(await screen.findByText('Explored 2 files')).toBeTruthy()
    expect(container.querySelector('[data-tool-summary] button[aria-expanded]')).not.toBeNull()
  })
})

describe('flat tool list approval surfacing', () => {
  it('keeps the approval visible in the same host when tool rows arrive', async () => {
    setApprovalRequest({ command: 'rm -rf /tmp/x', description: 'dangerous command', sessionId: 'sess-1' })
    const message = groupedPendingMessage()
    assert(message.role === 'assistant')

    const { container, rerender } = render(
      <GroupHarness message={{ ...message, content: [{ type: 'text', text: 'Waiting for approval.' }] }} />
    )

    const run = await screen.findByRole('button', { name: /Run/ })
    const host = run.closest('[data-approval-stack]')
    expect(host).not.toBeNull()
    expect(host?.parentElement?.getAttribute('data-slot')).toBe('aui_thread-content')
    expect(host?.closest('[hidden], [inert], [data-tool-row], [data-tool-group]')).toBeNull()

    rerender(<GroupHarness message={message} />)

    await waitFor(() => {
      expect(container.querySelector('[data-approval-stack]')).toBe(host)
      expect(screen.getByRole('button', { name: /Run/ })).toBe(run)
      expect(run.closest('[hidden], [inert]')).toBeNull()
      expect(screen.getByRole('button', { name: /Reject/ })).toBeTruthy()
    })
  })

  it('lets completed tool rows be dismissed', async () => {
    const { container } = render(<GroupHarness message={completedOnlyMessage()} />)

    const dismiss = await screen.findByLabelText('Dismiss')

    expect(container.querySelectorAll('[data-slot="tool-block"]').length).toBeGreaterThan(0)

    fireEvent.click(dismiss)

    await waitFor(() => {
      expect(screen.queryByLabelText('Dismiss')).toBeNull()
    })
  })

  it('keeps a dismissed row hidden after a remount (virtualization)', async () => {
    // The thread virtualizes, so a row's component unmounts/remounts as it
    // scrolls. Dismissal must persist across that — component-local state would
    // forget it and the row would pop back. Simulate the remount by unmounting
    // and rendering the same message fresh.
    const first = render(<GroupHarness message={completedOnlyMessage()} />)

    fireEvent.click(await screen.findByLabelText('Dismiss'))

    await waitFor(() => {
      expect(screen.queryByLabelText('Dismiss')).toBeNull()
    })

    first.unmount()

    render(<GroupHarness message={completedOnlyMessage()} />)

    // The row is the only thing this message renders, so staying dismissed
    // means nothing comes back — including its dismiss control.
    await waitFor(() => {
      expect(screen.queryByLabelText('Dismiss')).toBeNull()
    })
  })

  it('does not show dismiss for pending tool rows', async () => {
    const { container } = render(<GroupHarness message={pendingOnlyMessage()} />)

    await waitFor(() => {
      expect(container.querySelectorAll('[data-slot="tool-block"]').length).toBeGreaterThan(0)
    })

    expect(screen.queryByLabelText('Dismiss')).toBeNull()
  })
})

describe('tool lifecycle timestamps', () => {
  it('shows the precise call and completion times on a settled tool row', async () => {
    const { container } = render(<GroupHarness message={completedOnlyMessage()} />)

    await screen.findByText(/Read/)

    const timestamps = Array.from(container.querySelectorAll('[data-slot="timeline-timestamp"]')).map(node =>
      node.textContent?.trim()
    )

    const startedAt = createdAt.getTime() / 1000 + 10.125

    expect(timestamps).toContain(formatTimelineRange(startedAt, createdAt.getTime() / 1000 + 12.875))
  })

  it('shows the full lifecycle range when settled calls are collapsed', async () => {
    const { container } = render(<GroupHarness message={settledRunMessage()} />)

    await waitFor(() => expect(container.querySelector('[data-tool-summary]')).toBeTruthy())

    const timestamps = Array.from(container.querySelectorAll('[data-slot="timeline-timestamp"]')).map(node =>
      node.textContent?.trim()
    )

    expect(timestamps).toContain(
      formatTimelineRange(createdAt.getTime() / 1000 + 20, createdAt.getTime() / 1000 + 23.5)
    )
  })
})
