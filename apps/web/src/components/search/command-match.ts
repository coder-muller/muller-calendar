import type { Range } from "@/lib/calendar/event-search"

/**
 * How a typed query finds a command: accent- and case-insensitive, every typed
 * word must be somewhere in the label or in a keyword (synonym). A word that
 * starts a word of the label beats one inside a word of the label, which beats
 * one that only starts a keyword.
 */

/** Lowercase, accents stripped, one UTF-16 unit per unit so ranges map back. */
export function fold(text: string): string {
  let out = ""
  for (const ch of text) {
    const base = ch.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    out += base.length === ch.length ? base : ch.toLowerCase().padEnd(ch.length)
  }
  return out
}

export function queryWords(query: string): string[] {
  return fold(query).split(/\s+/).filter(Boolean)
}

const WORD_CHAR = /[\p{L}\p{N}]/u

/** Score of a label hit: starts the label, starts a word, sits inside a word. */
export const LABEL_START = 300
export const LABEL_WORD = 200
export const LABEL_INSIDE = 100
/** Score of a keyword hit (only word starts count). */
export const KEYWORD_WORD = 50

export type CommandMatch = {
  /** Mean of the best score of each typed word. */
  score: number
  /** Where the label matched, merged and sorted, for the highlight. */
  ranges: Range[]
  /** Every typed word starts a word of the label. */
  strong: boolean
}

function locate(text: string, word: string): { score: number; at: number } {
  if (text.startsWith(word)) return { score: LABEL_START, at: 0 }
  let inside = -1
  let from = 0
  while (from <= text.length) {
    const at = text.indexOf(word, from)
    if (at === -1) break
    if (!WORD_CHAR.test(text[at - 1] ?? " ")) {
      return { score: LABEL_WORD, at }
    }
    if (inside === -1) inside = at
    from = at + 1
  }
  return inside === -1
    ? { score: 0, at: -1 }
    : { score: LABEL_INSIDE, at: inside }
}

function startsAWord(text: string, word: string): boolean {
  let from = 0
  while (from <= text.length) {
    const at = text.indexOf(word, from)
    if (at === -1) return false
    if (!WORD_CHAR.test(text[at - 1] ?? " ")) return true
    from = at + 1
  }
  return false
}

function merge(ranges: Range[]): Range[] {
  const sorted = ranges.toSorted((a, b) => a[0] - b[0])
  const out: Range[] = []
  for (const range of sorted) {
    const last = out.at(-1)
    if (last && range[0] <= last[1]) {
      out[out.length - 1] = [last[0], Math.max(last[1], range[1])]
    } else out.push(range)
  }
  return out
}

/** Scores `label` (and `keywords`) against `query`; null when a word is nowhere. */
export function matchCommand(
  query: string,
  label: string,
  keywords: readonly string[] = []
): CommandMatch | null {
  const words = queryWords(query)
  if (words.length === 0) return null
  const foldedLabel = fold(label)
  const foldedKeywords = keywords.map(fold)
  const ranges: Range[] = []
  let total = 0
  let strong = true
  for (const word of words) {
    const inLabel = locate(foldedLabel, word)
    let best = inLabel.score
    if (inLabel.score < LABEL_WORD) strong = false
    if (inLabel.score > 0) ranges.push([inLabel.at, inLabel.at + word.length])
    if (best < KEYWORD_WORD) {
      if (foldedKeywords.some((key) => startsAWord(key, word))) {
        best = KEYWORD_WORD
      }
    }
    if (best === 0) return null
    total += best
  }
  return { score: total / words.length, ranges: merge(ranges), strong }
}
