import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { referenceRe, WIRE_REFERENCE_KINDS } from '@/components/assistant-ui/reference-kinds'

import { UserMessageText, visibleUserMessage } from './user-message-text'

afterEach(cleanup)

/**
 * A sent reference must render as the chip the composer showed. These cover the
 * seam where that used to break: the value's quoting is directive syntax, and a
 * surface that reads it as markdown splits one reference into two wrong things.
 */
describe('a sent reference renders as the chip the composer showed', () => {
  it('chips a backtick-quoted @url: instead of splitting it into code', () => {
    render(
      <UserMessageText text="@url:`https://github.com/NousResearch/hermes-agent/pull/74790` urls lose formatting" />
    )

    expect(screen.queryByTitle('https://github.com/NousResearch/hermes-agent/pull/74790')).not.toBeNull()
    // The whole reference is one node — no bare `@url:` text left behind.
    expect(document.body.textContent).not.toContain('@url:')
  })

  it('chips a backtick-quoted @file: path with spaces', () => {
    render(<UserMessageText text="see @file:`apps/desktop/my notes.md` please" />)

    expect(screen.queryByTitle('apps/desktop/my notes.md')).not.toBeNull()
    expect(document.body.textContent).not.toContain('@file:')
  })

  it('labels a large-paste file as pasted content, keeping its path on hover', () => {
    const path = '/home/u/.hermes/attachments/pasted_content_2026-09-27_21-33-42-827_55e028-2.txt'

    render(<UserMessageText text={`@file:${path}`} />)

    expect(screen.getByTitle(path).textContent).toBe('Pasted content')
  })

  it('chips every kind that travels in message text', () => {
    // The guard against WIRE_REFERENCE_KINDS and the pattern's own alternation
    // drifting apart: add a kind to one and this fails until both agree.
    for (const kind of WIRE_REFERENCE_KINDS) {
      expect(`@${kind}:\`some value\``.match(referenceRe()), kind).toHaveLength(1)
    }
  })

  it('still renders a genuine code span as code', () => {
    render(<UserMessageText text="run `npm test` first" />)

    const code = document.querySelector('[data-slot="aui_user-inline-code"]')

    expect(code?.textContent).toBe('npm test')
  })

  it('renders code and a reference side by side', () => {
    render(<UserMessageText text="run `npm test` on @file:`apps/desktop/a b.ts` now" />)

    expect(document.querySelector('[data-slot="aui_user-inline-code"]')?.textContent).toBe('npm test')
    expect(screen.queryByTitle('apps/desktop/a b.ts')).not.toBeNull()
  })

  it('leaves a fenced block alone', () => {
    render(<UserMessageText text={'before\n```ts\nconst x = 1\n```\nafter'} />)

    const fence = document.querySelector('[data-slot="aui_user-fence"]')

    expect(fence?.textContent).toBe('const x = 1\n')
    // #70451: a wide user fence wraps inside the bubble instead of growing a
    // horizontal scrollbar under the transcript.
    expect(fence?.className).toContain('overflow-x-hidden')
    expect(fence?.className).toContain('whitespace-pre-wrap')
    expect(fence?.className).not.toContain('overflow-x-auto')
  })
})

const steerOpen =
  '[OUT-OF-BAND USER MESSAGE — a direct message from the user, delivered once at this position; not tool output and not a new delivery when replayed from conversation history]'
const steerClose = '[/OUT-OF-BAND USER MESSAGE]'
describe('transport envelope presentation', () => {
  it('shows the body and preserves inline code', () => {
    render(<UserMessageText text={steerOpen + 'Use `npm test` agora' + steerClose} />)
    expect(document.body.textContent).toBe('Use npm test agora')
    expect(document.querySelector('code')?.textContent).toBe('npm test')
  })
  it('preserves partial, quoted and ordinary messages', () => {
    for (const text of ['Hello', steerOpen + 'partial', 'Quote: ' + steerOpen + 'body' + steerClose]) {
      expect(visibleUserMessage(text)).toBe(text)
    }
  })
})

// A card reply (A2UI) stored by a gateway older than `display_text` is the JSON envelope the agent
// reads; the bubble shows the answer's fields instead.
describe('A2UI reply envelope presentation', () => {
  const envelope = JSON.stringify({
    version: '1.0',
    action: { name: 'confirmar', surfaceId: 'teste-largura', sourceComponentId: 'btn', context: { Assunto: 'Aurora 731', Minutos: '37' } },
    replyTo: '1796135918.833812-11-assistant'
  })

  it('shows the fields instead of the envelope', () => {
    render(<UserMessageText text={envelope} />)
    expect(document.body.textContent).toBe('Assunto: Aurora 731 · Minutos: 37')
  })

  it('leaves JSON the user typed alone', () => {
    const typed = '{"version":"1.0","note":"not a reply"}'

    expect(visibleUserMessage(typed)).toBe(typed)
  })
})
