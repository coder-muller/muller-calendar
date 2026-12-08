/**
 * Event templates: the types and the field engine. Pure, no React.
 *
 * A template's title and description may hold markers such as `{Cliente}`.
 * When a template is used, each marker becomes a "spot" inside the text: the
 * text shown is the template with the spots' values (or their names, while
 * unfilled) in place, and every keystroke is read back into the values.
 */

export type Template = {
  id: string
  name: string
  title: string
  description: string
  calendarId: string
  /** How many times the space used it; orders the quick strip. */
  usageCount: number
}

export type Values = Record<string, string>

/** `statics.length === fields.length + 1`: text, field, text, field, text. */
export type Parsed = { statics: string[]; fields: string[] }

export type Range = {
  name: string
  start: number
  end: number
  filled: boolean
}

export type Rendered = { text: string; ranges: Range[] }

const MARKER = /\{([^{}]*)\}/g
const MAX_FIELD_NAME = 40

/** Splits a template text into static strings and field names. */
export function parseTemplate(text: string): Parsed {
  const statics: string[] = []
  const fields: string[] = []
  let current = ""
  let last = 0
  for (const match of text.matchAll(MARKER)) {
    const name = (match[1] ?? "").trim()
    if (name === "" || name.length > MAX_FIELD_NAME) continue
    current += text.slice(last, match.index)
    statics.push(current)
    fields.push(name)
    current = ""
    last = match.index + match[0].length
  }
  statics.push(current + text.slice(last))
  return { statics, fields }
}

/** Unique field names in order of first appearance (title, then description). */
export function fieldNames(...parsed: Parsed[]): string[] {
  const seen = new Set<string>()
  for (const item of parsed) for (const name of item.fields) seen.add(name)
  return [...seen]
}

/** The text with the values in place; an unfilled spot shows its own name. */
export function render(parsed: Parsed, values: Values): Rendered {
  let text = ""
  const ranges: Range[] = []
  parsed.fields.forEach((name, index) => {
    text += parsed.statics[index]
    const value = values[name] ?? ""
    const filled = value !== ""
    const shown = filled ? value : name
    ranges.push({
      name,
      start: text.length,
      end: text.length + shown.length,
      filled,
    })
    text += shown
  })
  text += parsed.statics[parsed.fields.length]
  return { text, ranges }
}

type Span = { name: string; start: number; end: number; value: string }

/**
 * Where each spot is in `text` and what it holds, found by matching the
 * static parts in order: anchored prefix and suffix, then greedy-left between
 * them. `null` when the fixed text no longer matches.
 */
function locate(parsed: Parsed, text: string): Span[] | null {
  const { statics, fields } = parsed
  const first = statics[0] ?? ""
  const last = statics[fields.length] ?? ""
  if (fields.length === 0) return text === first ? [] : null
  if (text.length < first.length + last.length) return null
  if (!text.startsWith(first) || !text.endsWith(last)) return null
  const limit = text.length - last.length
  const spans: Span[] = []
  let position = first.length
  for (let index = 0; index < fields.length; index++) {
    const name = fields[index] ?? ""
    let end = limit
    let next = limit
    if (index < fields.length - 1) {
      const separator = statics[index + 1] ?? ""
      const found = text.indexOf(separator, position)
      if (found === -1 || found + separator.length > limit) return null
      end = found
      next = found + separator.length
    }
    spans.push({ name, start: position, end, value: text.slice(position, end) })
    position = next
  }
  return spans
}

/**
 * Reads the values back out of what the person typed. `prev` tells which
 * spots were unfilled (their text is the name), `caret` which spot is being
 * edited when a name appears twice. Returns `null` when the fixed text was
 * edited: the text is then just text.
 */
export function readBack(
  parsed: Parsed,
  text: string,
  prev: Values,
  caret?: number
): { values: Values; spans: Span[] } | null {
  const spans = locate(parsed, text)
  if (!spans) return null
  const values: Values = {}
  for (const name of new Set(parsed.fields)) {
    const own = spans.filter((span) => span.name === name)
    const shown = prev[name] || name
    const edited =
      (caret === undefined
        ? undefined
        : own.find((span) => span.start <= caret && caret <= span.end)) ??
      own.find((span) => span.value !== shown) ??
      own[0]
    const value = edited?.value ?? ""
    // A spot showing its own name that was unfilled stays unfilled.
    values[name] = value === name && !prev[name] ? "" : value
  }
  return { values, spans }
}

export type Side = "title" | "description"

export type EditorState = {
  parsed: Record<Side, Parsed>
  values: Values
  text: Record<Side, string>
  /** A side whose fixed text was edited is detached: plain text. */
  attached: Record<Side, boolean>
}

const NO_FIELDS: Parsed = { statics: [""], fields: [] }

export function plainState(title = "", description = ""): EditorState {
  return {
    parsed: { title: NO_FIELDS, description: NO_FIELDS },
    values: {},
    text: { title, description },
    attached: { title: false, description: false },
  }
}

export function templateState(template: {
  title: string
  description: string
}): EditorState {
  const parsed = {
    title: parseTemplate(template.title),
    description: parseTemplate(template.description),
  }
  const base: EditorState = {
    parsed,
    values: {},
    text: { title: "", description: "" },
    attached: {
      title: parsed.title.fields.length > 0,
      description: parsed.description.fields.length > 0,
    },
  }
  const title = render(parsed.title, {}).text
  const description = render(parsed.description, {}).text
  return { ...base, text: { title, description } }
}

/** The highlighted spots of a side (none once it is detached). */
export function rangesOf(state: EditorState, side: Side): Range[] {
  if (!state.attached[side]) return []
  return render(state.parsed[side], state.values).ranges
}

export type Edit = { state: EditorState; selection: [number, number] }

/**
 * A keystroke in one side: reads the values back, re-renders the attached
 * sides (so a name used in both is one value) and says where the caret goes.
 */
export function edit(
  state: EditorState,
  side: Side,
  text: string,
  caret: number
): Edit {
  const other: Side = side === "title" ? "description" : "title"
  const same = { selection: [caret, caret] as [number, number] }

  if (!state.attached[side]) {
    return {
      state: { ...state, text: { ...state.text, [side]: text } },
      ...same,
    }
  }
  const read = readBack(state.parsed[side], text, state.values, caret)
  if (!read) {
    return {
      state: {
        ...state,
        text: { ...state.text, [side]: text },
        attached: { ...state.attached, [side]: false },
      },
      ...same,
    }
  }

  const values = { ...state.values, ...read.values }
  const rendered = render(state.parsed[side], values)
  const next: EditorState = {
    ...state,
    values,
    text: {
      ...state.text,
      [side]: rendered.text,
      ...(state.attached[other]
        ? { [other]: render(state.parsed[other], values).text }
        : {}),
    },
  }

  if (rendered.text === text) return { state: next, ...same }
  // The text changed under the caret: stay in the spot being edited.
  const index = read.spans.findIndex(
    (span) => span.start <= caret && caret <= span.end
  )
  const span = read.spans[index]
  const range = rendered.ranges[index]
  if (!span || !range) return { state: next, selection: [caret, caret] }
  if (!range.filled) return { state: next, selection: [range.start, range.end] }
  const at = Math.min(range.start + (caret - span.start), range.end)
  return { state: next, selection: [at, at] }
}

/** The spot Tab (or Shift+Tab) reaches from a selection; `undefined` at the end. */
export function adjacentRange(
  ranges: readonly Range[],
  from: number,
  to: number,
  direction: 1 | -1
): Range | undefined {
  if (direction === 1) {
    return ranges.find((range) => range.start > from && range.start >= to)
  }
  return ranges.findLast((range) => range.start < from && range.end <= from)
}

/** Names still waiting for a value, across both sides, in order. */
export function unfilled(state: EditorState): string[] {
  return fieldNames(
    ...(["title", "description"] as const)
      .filter((side) => state.attached[side])
      .map((side) => state.parsed[side])
  ).filter((name) => !state.values[name])
}
