import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { $previewStatusBySession, recordPreviewArtifact, retirePreviewArtifactForTarget } from './preview-status'
import { clearAllSessionStates, recordSessionEventScope } from './session-states'

const ids = (sid: string) => ($previewStatusBySession.get()[sid] ?? []).map(item => item.id)

// Session ids are unique per test: a runtime-only dismissal lives in a module-level map for the
// renderer's lifetime (by design), so reusing one would carry a retirement into the next test.
beforeEach(() => {
  window.localStorage.clear()
  $previewStatusBySession.set({})
})

afterEach(() => {
  clearAllSessionStates()
})

describe('retirePreviewArtifactForTarget', () => {
  it('removes the chip for that target and keeps it hidden when the tool row re-registers it', () => {
    recordPreviewArtifact('exact', '/work/chart.html', '/work')
    recordPreviewArtifact('exact', '/work/notes.html', '/work')

    expect(retirePreviewArtifactForTarget('exact', '/work/chart.html')).toBe(true)
    expect(ids('exact')).toEqual(['/work/notes.html'])

    recordPreviewArtifact('exact', '/work/chart.html', '/work')
    expect(ids('exact')).toEqual(['/work/notes.html'])
  })

  it('matches the file however the directive and the tool spelled it against the session cwd', () => {
    recordPreviewArtifact('spelling', 'chart.html', '/work')
    recordPreviewArtifact('spelling', '/work/report.html', '/work')

    expect(retirePreviewArtifactForTarget('spelling', '/work/chart.html')).toBe(true)
    expect(retirePreviewArtifactForTarget('spelling', 'report.html')).toBe(true)
    expect($previewStatusBySession.get().spelling).toBeUndefined()
  })

  it('leaves other targets and other sessions alone, and reports an unknown target', () => {
    recordPreviewArtifact('mine', '/work/notes.html', '/work')
    recordPreviewArtifact('theirs', '/work/chart.html', '/work')

    expect(retirePreviewArtifactForTarget('mine', '/work/chart.html')).toBe(false)
    expect(retirePreviewArtifactForTarget('mine', '')).toBe(false)
    expect(ids('mine')).toEqual(['/work/notes.html'])
    expect(ids('theirs')).toEqual(['/work/chart.html'])
  })

  it('remembers the retirement under the stored session like a manual close', () => {
    recordSessionEventScope({ session_id: 'runtime-a', connectionId: 'local', profile: 'alpha' })
    recordPreviewArtifact('runtime-a', '/work/chart.html', '/work', 'stored-1')

    expect(retirePreviewArtifactForTarget('runtime-a', '/work/chart.html', 'stored-1')).toBe(true)

    // A reconnect replays the tool row under a new runtime id for the same stored session.
    recordSessionEventScope({ session_id: 'runtime-b', connectionId: 'local', profile: 'alpha' })
    recordPreviewArtifact('runtime-b', '/work/chart.html', '/work', 'stored-1')
    expect(ids('runtime-b')).toEqual([])
  })
})
