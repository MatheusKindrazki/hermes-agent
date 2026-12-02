import { cleanup, render } from '@testing-library/react'
import { atom } from 'nanostores'
import { afterEach, expect, it, vi } from 'vitest'

import type * as SessionModule from '@/app/chat/session-view'
import { type SessionView, useSessionView } from '@/app/chat/session-view'
import { $previewStatusBySession, recordPreviewArtifact } from '@/store/preview-status'

import { InlinePreviewDirective } from './inline-preview-directive'

vi.mock('@/app/chat/session-view', async original => ({
  ...(await original<typeof SessionModule>()),
  useSessionView: vi.fn()
}))

const ids = (sid: string) => ($previewStatusBySession.get()[sid] ?? []).map(item => item.id)

function mockView(runtimeId: string | null, storedId: string | null, cwd = '/work') {
  const view = { $cwd: atom(cwd), $runtimeId: atom(runtimeId), $storedId: atom(storedId) }
  vi.mocked(useSessionView).mockReturnValue(view as unknown as SessionView)
}

afterEach(() => {
  cleanup()
  $previewStatusBySession.set({})
  localStorage.clear()
})

// The frame is the deliverable; the composer chip for the same file would only duplicate it. The chip
// was offered when the write completed, before the reply with the directive arrived.
it('retires the composer chip for the file it renders and keeps it retired on re-registration', () => {
  mockView('runtime', 'stored')
  recordPreviewArtifact('runtime', '/work/chart.html', '/work', 'stored')
  recordPreviewArtifact('runtime', '/work/notes.html', '/work', 'stored')

  // Still streaming: the frame has not read the file yet, the chip already goes.
  render(<InlinePreviewDirective attrs={{ file: 'chart.html' }} streaming />)

  expect(ids('runtime')).toEqual(['/work/notes.html'])

  recordPreviewArtifact('runtime', '/work/chart.html', '/work', 'stored')
  expect(ids('runtime')).toEqual(['/work/notes.html'])
})

it('touches nothing while the chat has no session yet', () => {
  mockView(null, null)
  recordPreviewArtifact('other', '/work/chart.html', '/work')

  render(<InlinePreviewDirective attrs={{ file: '/work/chart.html' }} streaming />)

  expect(ids('other')).toEqual(['/work/chart.html'])
})
