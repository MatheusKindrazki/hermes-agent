import { describe, expect, it } from 'vitest'

import { deriveChangedFiles, inlinePreviewPaths, withoutInlinePreviews } from './changed-files'

// A landed write with the diff the card counts from, the path exactly as the tool reported it.
const write = (path: string) => ({
  type: 'tool-call',
  toolName: 'write_file',
  args: { path },
  result: { success: true, path, inline_diff: `--- /dev/null\n+++ b/${path}\n+<html></html>` }
})

const text = (value: string) => ({ type: 'text', text: value })

describe('inlinePreviewPaths', () => {
  it('reads the file of every ::preview directive, however the model quoted it', () => {
    const parts = [
      text('Aqui está:\n\n::preview{file="/work/chart.html" height="480"}\n\nE as notas: ::preview{file=\'notes.html\'}'),
      write('/work/chart.html')
    ]

    expect([...inlinePreviewPaths(parts)]).toEqual(['/work/chart.html', 'notes.html'])
  })

  it('ignores prose, other directives and tool parts', () => {
    const parts = [text('std::vector is not a directive, nor is ::agenda{title="x"}'), write('/work/chart.html')]

    expect(inlinePreviewPaths(parts).size).toBe(0)
  })
})

describe('withoutInlinePreviews', () => {
  it('drops the file the reply previews inline, by its exact path', () => {
    const parts = [write('/work/chart.html'), text('::preview{file="/work/chart.html"}')]

    expect(withoutInlinePreviews(deriveChangedFiles(parts), parts)).toEqual([])
  })

  it('matches a relative directive against the absolute path the tool reported, and the reverse', () => {
    const relativeDirective = [write('/Users/me/work/out/chart.html'), text('::preview{file="out/chart.html"}')]
    const absoluteDirective = [write('out/chart.html'), text('::preview{file="/Users/me/work/out/chart.html"}')]

    expect(withoutInlinePreviews(deriveChangedFiles(relativeDirective), relativeDirective)).toEqual([])
    expect(withoutInlinePreviews(deriveChangedFiles(absoluteDirective), absoluteDirective)).toEqual([])
  })

  it('only matches on a path segment: a basename inside a longer name is another file', () => {
    const parts = [write('/work/populacao-parana.html'), text('::preview{file="parana.html"}')]

    expect(withoutInlinePreviews(deriveChangedFiles(parts), parts).map(file => file.path)).toEqual([
      '/work/populacao-parana.html'
    ])
  })

  it('keeps a second edited file the reply did not preview', () => {
    const parts = [write('/work/chart.html'), write('/work/data.json'), text('::preview{file="/work/chart.html"}')]

    expect(withoutInlinePreviews(deriveChangedFiles(parts), parts).map(file => file.path)).toEqual(['/work/data.json'])
  })

  it('hands the same list back when the reply has no directive', () => {
    const parts = [write('/work/chart.html'), text('Pronto.')]
    const files = deriveChangedFiles(parts)

    expect(withoutInlinePreviews(files, parts)).toBe(files)
  })
})
