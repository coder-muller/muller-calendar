import type { PDFFont } from "pdf-lib"

import { sanitizeText } from "./text"

/**
 * Text measuring, cleaning and wrapping for the PDF. Embedded fonts have no
 * fallback: a character the font lacks (emoji, CJK, Arabic…) would draw as an
 * empty box, so everything is cleaned against the font's own glyph set before
 * it is measured or drawn.
 */

const MAX_CACHED = 60_000

export class TextKit {
  private readonly sets = new Map<PDFFont, Set<number>>()
  private readonly widths = new Map<PDFFont, Map<string, number>>()

  /** Text the font can draw: NFC, whitespace as spaces, "\n" kept, no gaps. */
  clean(text: string, font: PDFFont): string {
    let set = this.sets.get(font)
    if (!set) {
      set = new Set(font.getCharacterSet())
      this.sets.set(font, set)
    }
    let out = ""
    for (const char of sanitizeText(text).normalize("NFC")) {
      if (char === "\n") out += char
      else if (/\s/.test(char)) out += " "
      else if (set.has(char.codePointAt(0)!)) out += char
    }
    return out
  }

  /** Width of one line of already cleaned text. */
  width(font: PDFFont, size: number, text: string): number {
    if (text === "") return 0
    let cache = this.widths.get(font)
    if (!cache) {
      cache = new Map()
      this.widths.set(font, cache)
    }
    if (cache.size > MAX_CACHED) cache.clear()
    const key = `${size}\u0000${text}`
    let width = cache.get(key)
    if (width === undefined) {
      width = font.widthOfTextAtSize(text, size)
      cache.set(key, width)
    }
    return width
  }

  /** One line cut with "…" when wider than `maxWidth`. */
  fit(font: PDFFont, size: number, text: string, maxWidth: number): string {
    if (this.width(font, size, text) <= maxWidth) return text
    const chars = Array.from(text)
    let low = 0
    let high = chars.length
    while (low < high) {
      const mid = (low + high + 1) >> 1
      const candidate = `${chars.slice(0, mid).join("").trimEnd()}…`
      if (this.width(font, size, candidate) <= maxWidth) low = mid
      else high = mid - 1
    }
    return `${chars.slice(0, low).join("").trimEnd()}…`
  }

  /**
   * Greedy word wrap. Paragraph breaks survive (one blank line at most, none
   * at the ends); a word wider than the column breaks by characters.
   */
  wrap(font: PDFFont, size: number, text: string, maxWidth: number): string[] {
    const lines: string[] = []
    for (const paragraph of text.split("\n")) {
      const words = paragraph.split(" ").filter(Boolean)
      if (words.length === 0) {
        if (lines.length > 0 && lines[lines.length - 1] !== "") lines.push("")
        continue
      }
      let line = ""
      for (const word of words) {
        const candidate = line ? `${line} ${word}` : word
        if (this.width(font, size, candidate) <= maxWidth) {
          line = candidate
          continue
        }
        if (line) lines.push(line)
        line = ""
        if (this.width(font, size, word) <= maxWidth) {
          line = word
          continue
        }
        const pieces = this.breakWord(font, size, word, maxWidth)
        line = pieces.pop() ?? ""
        lines.push(...pieces)
      }
      if (line) lines.push(line)
    }
    while (lines.length > 0 && lines[lines.length - 1] === "") lines.pop()
    return lines
  }

  /** At most `max` lines; the last one ends in "…" when text was cut. */
  clamp(
    font: PDFFont,
    size: number,
    lines: string[],
    max: number,
    maxWidth: number
  ): string[] {
    if (lines.length <= max) return lines
    const kept = lines.slice(0, max)
    kept[max - 1] = this.fit(font, size, `${kept[max - 1]}…`, maxWidth)
    return kept
  }

  private breakWord(
    font: PDFFont,
    size: number,
    word: string,
    maxWidth: number
  ): string[] {
    const chars = Array.from(word)
    const pieces: string[] = []
    let start = 0
    while (start < chars.length) {
      // A column holds far fewer characters than this, so the search stays
      // short even for a word of thousands of characters.
      let low = 1
      let high = Math.min(chars.length - start, 300)
      while (low < high) {
        const mid = (low + high + 1) >> 1
        const piece = chars.slice(start, start + mid).join("")
        if (this.width(font, size, piece) <= maxWidth) low = mid
        else high = mid - 1
      }
      pieces.push(chars.slice(start, start + low).join(""))
      start += low
    }
    return pieces
  }
}
