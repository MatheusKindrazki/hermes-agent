// Pure derivation for the assistant message's "N files changed" card: fold a
// turn's file-edit tool parts into one row per file. No React/DOM.

import {
  countDiffLineStats,
  fileEditBasename,
  fileEditPath,
  inlineDiffFromResult,
  isFileEditTool,
  parseMaybeObject
} from '@/components/assistant-ui/tool/fallback-model'
import { type ToolResultMetadata, toolResultRecord } from '@/lib/tool-result-metadata'
import { segmentTranscriptDirectives } from '@/lib/transcript-directives'

export interface ChangedFile {
  added: number
  /** Basename, for the row label. */
  name: string
  /** Path exactly as the tool reported it (absolute or repo-relative). */
  path: string
  removed: number
}

interface ChangedFilePart {
  toolResultMetadata?: ToolResultMetadata
  args?: unknown
  result?: unknown
  toolName?: unknown
  type?: unknown
}

/**
 * One row per file the turn edited, in first-touched order, with the +/- of
 * every edit to that file summed. Only landed edits with a diff count: a call
 * still running has no result, and a failed one changed nothing.
 */
export function deriveChangedFiles(parts: readonly unknown[]): ChangedFile[] {
  const byPath = new Map<string, ChangedFile>()

  for (const raw of parts) {
    const part = (raw ?? {}) as ChangedFilePart

    if (part.type !== 'tool-call' || typeof part.toolName !== 'string' || !isFileEditTool(part.toolName)) {
      continue
    }

    const result = toolResultRecord(part)
    const diff = inlineDiffFromResult(result)

    if (!diff) {
      continue
    }

    const path = fileEditPath(parseMaybeObject(part.args), result)

    if (!path) {
      continue
    }

    const stats = countDiffLineStats(diff)
    const existing = byPath.get(path)

    if (existing) {
      existing.added += stats.added
      existing.removed += stats.removed
    } else {
      byPath.set(path, { added: stats.added, name: fileEditBasename(path), path, removed: stats.removed })
    }
  }

  return [...byPath.values()]
}

function previewFilesInLine(line: string): string[] {
  return (segmentTranscriptDirectives(line) ?? []).flatMap(segment => {
    const file = segment.kind === 'directive' && segment.directive.name === 'preview' ? segment.directive.attrs.file : ''

    return file?.trim() ? [file.trim()] : []
  })
}

/**
 * Files the message already renders live through `::preview{file="…"}`. Read
 * with the segmenter the transcript renders from, so quoting and extra
 * attributes agree with what the person actually sees; line by line, because
 * the segmenter bounds one paragraph, not a whole reply.
 */
export function inlinePreviewPaths(parts: readonly unknown[]): Set<string> {
  const paths = new Set<string>()

  for (const raw of parts) {
    const part = (raw ?? {}) as { text?: unknown; type?: unknown }

    if (part.type !== 'text' || typeof part.text !== 'string' || !part.text.includes('::preview')) {
      continue
    }

    for (const line of part.text.split('\n')) {
      for (const file of previewFilesInLine(line)) {
        paths.add(file)
      }
    }
  }

  return paths
}

const normalizePath = (path: string) => path.trim().replace(/\\/g, '/').replace(/^\.\//, '')

/** The tool reports the path it was given and the directive may name the same
 *  file the other way round (relative vs absolute), so one may be a
 *  path-segment suffix of the other. A bare basename inside a longer name is
 *  not: `parana.html` is not `populacao-parana.html`. */
function sameFile(a: string, b: string): boolean {
  const left = normalizePath(a)
  const right = normalizePath(b)

  if (left === right) {
    return true
  }

  const [long, short] = left.length >= right.length ? [left, right] : [right, left]

  return short.length > 0 && long.endsWith(short) && long.charAt(long.length - short.length - 1) === '/'
}

/**
 * Drop the rows for files the message embeds as an inline preview: the frame
 * IS the deliverable, and a "1 file changed" card under it is chrome for a
 * file nobody needs to review. Same array back when nothing drops.
 */
export function withoutInlinePreviews(files: ChangedFile[], parts: readonly unknown[]): ChangedFile[] {
  const previewed = [...inlinePreviewPaths(parts)]

  if (previewed.length === 0) {
    return files
  }

  const kept = files.filter(file => !previewed.some(path => sameFile(file.path, path)))

  return kept.length === files.length ? files : kept
}
