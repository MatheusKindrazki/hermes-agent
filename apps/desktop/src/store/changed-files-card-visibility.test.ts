import { afterEach, describe, expect, it } from 'vitest'

import { $interfaceMode } from '@/store/interface-mode'
import { $changedFilesCardVisible } from '@/store/tool-view'

// Simple mode shows the deliverable; a scratch report or widget the agent wrote is not a change to
// review there. Advanced mode keeps the Cursor-style summary.
describe('changed-files card visibility by interface mode', () => {
  afterEach(() => {
    $interfaceMode.set('simple')
  })

  it('hides the card in simple mode and shows it in advanced mode', () => {
    $interfaceMode.set('simple')
    expect($changedFilesCardVisible.get()).toBe(false)
    $interfaceMode.set('advanced')
    expect($changedFilesCardVisible.get()).toBe(true)
  })
})
