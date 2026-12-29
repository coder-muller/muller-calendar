/**
 * Event templates: the field engine. Pure, no React, no DOM.
 *
 * A template's title and description may hold markers such as `{Cliente}`.
 * When a template is used, each marker becomes a "spot" inside the text: the
 * text shown is the template with the spots' values (or their names, while
 * unfilled) in place, and every keystroke is read back into the values. A
 * name used twice, in the title and the description, is one value.
 *
 * In the description a spot alone after a list marker (`• {Membro}`,
 * `1. {Ação}`) is a LIST spot: its value holds several items, the first one
 * after the template's own marker and each next one on a line of its own
 * with the marker repeated (`Ana\n• João\n• Bia`). Empty spots are allowed:
 * `finalize` drops the lines that stay empty when the event is saved.
 *
 * What counts as a marker: `{name}` with a name of 1-40 characters once
 * trimmed, no braces and no line break. Anything else, an unmatched brace
 * included, is plain text. Two markers with no text between them (`{A}{B}`)
 * could not be told apart once filled, so the second one stays plain text.
 */

type Values = Record<string, string>

/** The marker a list spot sits behind. `bullet: null` means numbered. */
type ListInfo = {
  indent: string
  bullet: string | null
  /** First number of a numbered list. */
  start: number
  /** `.` or `)` of a numbered list. */
  sep: string
}

/**
 * `statics.length === fields.length + 1`: text, field, text, field, text.
 * `lists[i]` says field `i` is a list spot (description only).
 */
type Parsed = {
  statics: string[]
  fields: string[]
  lists?: (ListInfo | null)[]
}

/** One item of a list value: `line` is where its marker starts, `start` its text. */
type ListItem = { line: number; start: number; end: number }

/** A spot in the text shown. Offsets are into that text. */
export type FieldRange = {
  name: string
  start: number
  end: number
  filled: boolean
  /** Set on list spots; `items` are absolute offsets, empty while unfilled. */
  list?: { info: ListInfo; items: ListItem[] }
}

type Rendered = { text: string; ranges: FieldRange[] }

const MARKER = /\{([^{}\n]*)\}/g
const MAX_FIELD_NAME = 40
const LIST_LEAD = /^( *)(?:([•*-])|(\d+)([.)])) $/
const ITEM_MARKER = /^ *(?:[•*-]|\d+[.)])(?: |$)/

function listInfoAt(
  statics: string[],
  index: number,
  count: number
): ListInfo | null {
  const before = statics[index] ?? ""
  const cut = before.lastIndexOf("\n")
  if (cut === -1 && index > 0) return null
  const match = LIST_LEAD.exec(before.slice(cut + 1))
  if (!match) return null
  const after = statics[index + 1] ?? ""
  // Spaces typed after the spot (easy to miss) still leave it alone.
  const alone =
    /^[ \t]*\n/.test(after) || (index === count - 1 && /^[ \t]*$/.test(after))
  if (!alone) return null
  return {
    indent: match[1] ?? "",
    bullet: match[2] ?? null,
    start: match[3] ? Number(match[3]) : 0,
    sep: match[4] ?? "",
  }
}

/** Splits a template text into static strings and field names. */
function parseTemplate(
  text: string,
  options: { lists?: boolean } = {}
): Parsed {
  const statics: string[] = []
  const fields: string[] = []
  let current = ""
  let last = 0
  for (const match of text.matchAll(MARKER)) {
    const name = (match[1] ?? "").trim()
    if (name === "" || name.length > MAX_FIELD_NAME) continue
    // Nothing between two markers: the second one stays plain text.
    if (fields.length > 0 && match.index === last) continue
    current += text.slice(last, match.index)
    statics.push(current)
    fields.push(name)
    current = ""
    last = match.index + match[0].length
  }
  statics.push(current + text.slice(last))
  if (!options.lists) return { statics, fields }
  return {
    statics,
    fields,
    lists: fields.map((_, index) => listInfoAt(statics, index, fields.length)),
  }
}

/** The unique field names of a template, title first, in order of appearance. */
export function templateFieldNames(title: string, description: string) {
  const names = new Set([
    ...parseTemplate(title).fields,
    ...parseTemplate(description).fields,
  ])
  return [...names]
}

// ---------------------------------------------------------------- lists

function prefix(info: ListInfo, index: number) {
  return info.bullet
    ? `${info.indent}${info.bullet} `
    : `${info.indent}${info.start + index}${info.sep} `
}

/** The items of a list value: line by line, a repeated marker stripped. */
function itemsOf(value: string): ListItem[] {
  const items: ListItem[] = []
  let line = 0
  value.split("\n").forEach((text, index) => {
    const lead = index === 0 ? 0 : (ITEM_MARKER.exec(text)?.[0].length ?? 0)
    items.push({ line, start: line + lead, end: line + text.length })
    line += text.length + 1
  })
  return items
}

function itemTexts(value: string) {
  return itemsOf(value).map((item) => value.slice(item.start, item.end))
}

/** Items back into a value: markers repeated, numbers sequential. */
function formatList(texts: readonly string[], info: ListInfo) {
  return texts
    .map((text, index) =>
      index === 0 ? text : `\n${prefix(info, index)}${text}`
    )
    .join("")
}

/** The non-empty items on one line, for a title or a plain spot. */
function joinItems(value: string) {
  return itemTexts(value)
    .filter((text) => text.trim() !== "")
    .join(", ")
}

/**
 * Puts a list value in order (markers present, numbers sequential, pasted
 * lines turned into items) and follows the caret through the change.
 */
function reflowList(
  value: string,
  info: ListInfo,
  caret?: number
): { value: string; caret?: number } {
  const items = itemsOf(value)
  const next = formatList(itemTexts(value), info)
  if (caret === undefined) return { value: next }
  const index = Math.max(
    items.findLastIndex((item) => item.line <= caret),
    0
  )
  const item = items[index]
  const target = itemsOf(next)[index]
  if (!item || !target) return { value: next, caret: next.length }
  const offset = Math.min(
    Math.max(caret - item.start, 0),
    item.end - item.start
  )
  return { value: next, caret: target.start + offset }
}

// ---------------------------------------------------------------- render

/** The text with the values in place; an unfilled spot shows its own name. */
function render(
  parsed: Parsed,
  values: Values,
  listNames?: ReadonlySet<string>
): Rendered {
  let text = ""
  const ranges: FieldRange[] = []
  parsed.fields.forEach((name, index) => {
    text += parsed.statics[index]
    const info = parsed.lists?.[index] ?? null
    const raw = values[name] ?? ""
    let filled = raw !== ""
    let shown = raw
    // A list's value in a plain spot (the title) is its items on one line.
    if (!info && filled && listNames?.has(name)) {
      shown = joinItems(raw)
      filled = shown !== ""
    }
    if (!filled) shown = name
    const start = text.length
    const range: FieldRange = {
      name,
      start,
      end: start + shown.length,
      filled,
    }
    if (info) {
      range.list = {
        info,
        items: filled
          ? itemsOf(raw).map((item) => ({
              line: start + item.line,
              start: start + item.start,
              end: start + item.end,
            }))
          : [],
      }
    }
    ranges.push(range)
    text += shown
  })
  text += parsed.statics[parsed.fields.length]
  return { text, ranges }
}

/** What to paint as highlights: a list's items one by one, markers left out. */
export function markSpans(ranges: readonly FieldRange[]) {
  const spans: { start: number; end: number; filled: boolean }[] = []
  for (const range of ranges) {
    if (range.list && range.filled) {
      for (const item of range.list.items) {
        if (item.end > item.start) {
          spans.push({ start: item.start, end: item.end, filled: true })
        }
      }
    } else {
      spans.push({ start: range.start, end: range.end, filled: range.filled })
    }
  }
  return spans
}

type Span = { name: string; start: number; end: number; value: string }

/**
 * Where each spot is in `text` and what it holds, found by matching the
 * static parts in order: anchored prefix and suffix, then between them. A
 * plain spot ends at the first match of the next static; a list spot (its
 * value spans lines) at the last one that leaves well-formed items. Matching
 * backtracks. `null` when the fixed text no longer matches.
 */
function locate(parsed: Parsed, text: string): Span[] | null {
  const { statics, fields } = parsed
  const first = statics[0] ?? ""
  const last = statics[fields.length] ?? ""
  if (fields.length === 0) return text === first ? [] : null
  if (text.length < first.length + last.length) return null
  if (!text.startsWith(first) || !text.endsWith(last)) return null
  const limit = text.length - last.length

  // A (spot, position) that led nowhere leads nowhere again: remember it, so
  // a broken separator costs O(spots × separators), not every combination.
  const failed = new Set<number>()
  function from(index: number, position: number): Span[] | null {
    const memo = index * (text.length + 1) + position
    if (failed.has(memo)) return null
    const result = tryFrom(index, position)
    if (!result) failed.add(memo)
    return result
  }

  function tryFrom(index: number, position: number): Span[] | null {
    const name = fields[index] ?? ""
    if (index === fields.length - 1) {
      const span = { name, start: position, end: limit }
      return [{ ...span, value: text.slice(position, limit) }]
    }
    // Never empty: `parseTemplate` keeps text between two spots.
    const separator = statics[index + 1] ?? ""
    const found: number[] = []
    for (
      let at = text.indexOf(separator, position);
      at !== -1 && at + separator.length <= limit;
      at = text.indexOf(separator, at + 1)
    ) {
      found.push(at)
    }
    const isList = Boolean(parsed.lists?.[index])
    const wellFormed = (at: number) =>
      text
        .slice(position, at)
        .split("\n")
        .slice(1)
        .every((line) => ITEM_MARKER.test(line))
    const order = isList
      ? [...found.filter(wellFormed).toReversed(), ...found]
      : found
    for (const at of order) {
      const rest = from(index + 1, at + separator.length)
      if (rest) {
        const span = { name, start: position, end: at }
        return [{ ...span, value: text.slice(position, at) }, ...rest]
      }
    }
    return null
  }

  return from(0, first.length)
}

/**
 * Reads the values back out of what the person typed. `prev` tells which
 * spots were unfilled (their text is the name), `caret` which spot is being
 * edited when a name appears twice. Returns `null` when the fixed text was
 * edited: the text is then just text.
 */
function readBack(
  parsed: Parsed,
  text: string,
  prev: Values,
  caret?: number,
  listNames?: ReadonlySet<string>
): { values: Values; spans: Span[] } | null {
  const spans = locate(parsed, text)
  if (!spans) return null
  const shownOf = (span: Span, index: number) => {
    const before = prev[span.name] ?? ""
    if (before && !parsed.lists?.[index] && listNames?.has(span.name)) {
      return joinItems(before) || span.name
    }
    return before || span.name
  }
  const values: Values = {}
  for (const name of new Set(parsed.fields)) {
    const own = spans
      .map((span, index) => ({ span, index }))
      .filter((item) => item.span.name === name)
    const edited =
      (caret === undefined
        ? undefined
        : own.find(({ span }) => span.start <= caret && caret <= span.end)) ??
      own.find((item) => item.span.value !== shownOf(item.span, item.index)) ??
      own[0]
    const info = edited ? parsed.lists?.[edited.index] : null
    const value = edited?.span.value ?? ""
    const unchanged =
      edited !== undefined && value === shownOf(edited.span, edited.index)
    if (edited && !info && unchanged && listNames?.has(name)) {
      // A list's items shown on one line: untouched, the list stays as is.
      values[name] = prev[name] ?? ""
    } else if (value === name && !prev[name]) {
      // A spot showing its own name that was unfilled stays unfilled.
      values[name] = ""
    } else {
      values[name] = info && value ? reflowList(value, info).value : value
    }
  }
  return { values, spans }
}

// ---------------------------------------------------------------- state

export type Side = "title" | "description"

export type EditorState = {
  parsed: Record<Side, Parsed>
  values: Values
  text: Record<Side, string>
  /** A side whose fixed text was edited is detached: plain text. */
  attached: Record<Side, boolean>
  /** Fields that are a list spot somewhere: elsewhere they show one line. */
  listNames: ReadonlySet<string>
}

const NO_FIELDS: Parsed = { statics: [""], fields: [] }

/** No template: both sides are just text. */
export function plainState(title = "", description = ""): EditorState {
  return {
    parsed: { title: NO_FIELDS, description: NO_FIELDS },
    values: {},
    text: { title, description },
    attached: { title: false, description: false },
    listNames: new Set(),
  }
}

/** A template just applied: every spot unfilled, showing its name. */
export function templateState(template: {
  title: string
  description: string
}): EditorState {
  const parsed = {
    title: parseTemplate(template.title),
    description: parseTemplate(template.description, { lists: true }),
  }
  const listNames = new Set(
    parsed.description.fields.filter((_, index) =>
      Boolean(parsed.description.lists?.[index])
    )
  )
  return {
    parsed,
    values: {},
    text: {
      title: render(parsed.title, {}, listNames).text,
      description: render(parsed.description, {}, listNames).text,
    },
    attached: {
      title: parsed.title.fields.length > 0,
      description: parsed.description.fields.length > 0,
    },
    listNames,
  }
}

/** The highlighted spots of a side (none once it is detached). */
export function rangesOf(state: EditorState, side: Side): FieldRange[] {
  if (!state.attached[side]) return []
  return render(state.parsed[side], state.values, state.listNames).ranges
}

/**
 * Every field filled at once, as the iOS app's form does (one input per
 * field instead of spots inside the text). A list field's value comes one
 * item per line and gets the template's markers here.
 */
export function fillTemplate(
  state: EditorState,
  values: Readonly<Record<string, string>>
): EditorState {
  const { fields, lists } = state.parsed.description
  const next: Values = {}
  for (const [name, value] of Object.entries(values)) {
    const info = lists?.[fields.indexOf(name)] ?? null
    next[name] = info ? formatList(itemTexts(value), info) : value
  }
  return withValues(state, next)
}

/** New values, the attached sides rendered again. */
function withValues(state: EditorState, values: Values): EditorState {
  const text = { ...state.text }
  for (const side of ["title", "description"] as const) {
    if (state.attached[side]) {
      text[side] = render(state.parsed[side], values, state.listNames).text
    }
  }
  return { ...state, values, text }
}

export type Edit = { state: EditorState; selection: [number, number] }

/** What Tab does on arriving at a spot: select it, or step into a list. */
export function enterRange(range: FieldRange): [number, number] {
  if (range.list && range.filled) {
    const empty = range.list.items.find((item) => item.start === item.end)
    const at = empty ? empty.start : range.end
    return [at, at]
  }
  return [range.start, range.end]
}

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
  const same = { selection: [caret, caret] as [number, number] }

  if (!state.attached[side]) {
    return {
      state: { ...state, text: { ...state.text, [side]: text } },
      ...same,
    }
  }
  const read = readBack(
    state.parsed[side],
    text,
    state.values,
    caret,
    state.listNames
  )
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
  const rendered = render(state.parsed[side], values, state.listNames)
  const next = withValues(state, values)

  if (rendered.text === text) return { state: next, ...same }
  // The text changed under the caret: stay in the spot being edited.
  const index = read.spans.findIndex(
    (span) => span.start <= caret && caret <= span.end
  )
  const span = read.spans[index]
  const range = rendered.ranges[index]
  if (!span || !range) return { state: next, selection: [caret, caret] }
  if (!range.filled) return { state: next, selection: [range.start, range.end] }
  const info = state.parsed[side].lists?.[index]
  const at = info
    ? range.start +
      (reflowList(span.value, info, caret - span.start).caret ?? 0)
    : Math.min(range.start + (caret - span.start), range.end)
  return { state: next, selection: [at, at] }
}

/**
 * Enter or Backspace inside a list spot of the description, where the plain
 * text edit is not enough. `null`: let the key do its normal thing (Enter in
 * a filled item inserts a line, and the next `edit` adds the marker).
 *
 * - Enter on an empty item ends the list: the item goes and the caret moves
 *   to the next spot (or the end of the list).
 * - Enter on a list that is still its placeholder only moves on.
 * - Backspace right after an item's marker joins the item to the one above.
 * - Backspace at the very start of any spot (title or description, list or
 *   plain) is swallowed: the character before it is fixed text, and deleting
 *   it would detach the whole side.
 */
export function listKey(
  state: EditorState,
  key: "Enter" | "Backspace",
  from: number,
  to: number,
  side: Side = "description"
): Edit | null {
  if (!state.attached[side]) return null
  if (key === "Backspace" && from === to) {
    const atStart = rangesOf(state, side).some((range) => range.start === from)
    if (atStart) return { state: { ...state }, selection: [from, to] }
  }
  if (side !== "description") return null
  const ranges = rangesOf(state, "description")
  const index = ranges.findIndex(
    (range) => range.list && range.start <= from && to <= range.end
  )
  const range = ranges[index]
  if (!range?.list) return null

  if (!range.filled) {
    if (key !== "Enter") return null
    const following = adjacentRange(ranges, range.start, range.end, 1)
    return {
      state: { ...state },
      selection: following ? enterRange(following) : [from, to],
    }
  }
  if (from !== to) return null

  const value = state.values[range.name] ?? ""
  const info = range.list.info
  const items = itemsOf(value)
  const texts = itemTexts(value)
  const at = from - range.start
  const k = items.findLastIndex((item) => item.line <= at)
  const item = items[k]
  if (!item) return null

  if (key === "Enter") {
    if ((texts[k] ?? "").trim() !== "") return null
    const remaining = texts.filter((_, position) => position !== k)
    const next = withValues(state, {
      ...state.values,
      [range.name]: formatList(remaining, info),
    })
    const after = rangesOf(next, "description")
    const list = after[index]
    if (!list) return { state: next, selection: [from, to] }
    const following = adjacentRange(after, list.start, list.end, 1)
    return {
      state: next,
      selection: following ? enterRange(following) : [list.end, list.end],
    }
  }

  if (k < 1 || at !== item.start) return null
  const above = texts[k - 1] ?? ""
  const merged = texts.flatMap((text, position) => {
    if (position === k) return []
    return position === k - 1 ? [above + (texts[k] ?? "")] : [text]
  })
  const nextValue = formatList(merged, info)
  const next = withValues(state, { ...state.values, [range.name]: nextValue })
  const list = rangesOf(next, "description")[index]
  if (!list) return { state: next, selection: [from, to] }
  if (!list.filled) return { state: next, selection: [list.start, list.end] }
  const target = itemsOf(nextValue)[k - 1]
  const caret = list.start + (target?.start ?? 0) + above.length
  return { state: next, selection: [caret, caret] }
}

/** The spot Tab (or Shift+Tab) reaches from a selection; `undefined` at the end. */
export function adjacentRange(
  ranges: readonly FieldRange[],
  from: number,
  to: number,
  direction: 1 | -1
): FieldRange | undefined {
  if (direction === 1) {
    return ranges.find((range) => range.start > from && range.start >= to)
  }
  return ranges.findLast((range) => range.start < from && range.end <= from)
}

// ---------------------------------------------------------------- saving

type Piece = { kind: "text"; text: string } | { kind: "spot"; index: number }

/** The template description cut into its lines of statics and spots. */
function templateLines(parsed: Parsed): Piece[][] {
  const lines: Piece[][] = [[]]
  parsed.statics.forEach((fixed, index) => {
    fixed.split("\n").forEach((part, position) => {
      if (position > 0) lines.push([])
      if (part !== "") lines.at(-1)?.push({ kind: "text", text: part })
    })
    if (index < parsed.fields.length) {
      lines.at(-1)?.push({ kind: "spot", index })
    }
  })
  return lines
}

function tidyDescription(text: string) {
  return text.replace(/\n{3,}/g, "\n\n").trim()
}

/** Where a spot's value is dropped from the title: removed, then cleaned up. */
const GAP = "\u0000"
const SEP = String.raw`(?:[—–·/,:×|]|(?<!\S)-(?!\S))`

function tidyTitle(text: string) {
  const brackets = new RegExp(
    String.raw`[(\[][\s${GAP}]*${GAP}[\s${GAP}]*[)\]]`,
    "g"
  )
  const runs = new RegExp(String.raw`${GAP}(?:\s*${SEP}?\s*${GAP})+`, "g")
  return text
    .replace(brackets, GAP)
    .replace(runs, GAP)
    .replace(new RegExp(String.raw`(${SEP})\s*${GAP}\s*${SEP}`, "g"), "$1")
    .replace(new RegExp(String.raw`${SEP}\s*${GAP}\s*(?=[)\]])`, "g"), "")
    .replace(new RegExp(String.raw`([(\[])\s*${GAP}\s*${SEP}\s*`, "g"), "$1")
    .replace(new RegExp(String.raw`\s*${SEP}\s*${GAP}(?=\s*[(\[])`, "g"), "")
    .replace(new RegExp(String.raw`^\s*${GAP}\s*(?:${SEP}\s*)?`), "")
    .replace(new RegExp(String.raw`(?:\s*${SEP})?\s*${GAP}\s*$`), "")
    .replaceAll(GAP, "")
    .replace(/[ \t]+/g, " ")
    .trim()
}

type DescriptionPlan = { text: string; dim: Set<number> }

/**
 * The description as it will be saved, and the lines (by offset into the
 * text shown) that will be left out: lines whose spots are all empty, a list
 * with no items and the label just above it, and empty items of a list.
 */
function planDescription(state: EditorState): DescriptionPlan {
  if (!state.attached.description) {
    return { text: tidyDescription(state.text.description), dim: new Set() }
  }
  const parsed = state.parsed.description
  const shown = render(parsed, state.values, state.listNames)
  const lines = templateLines(parsed)

  const status = parsed.fields.map((name, index) => {
    const raw = state.values[name] ?? ""
    const info = parsed.lists?.[index]
    if (info) {
      const kept = itemTexts(raw).filter((text) => text.trim() !== "")
      return { filled: kept.length > 0, out: formatList(kept, info) }
    }
    const joined = state.listNames.has(name) ? joinItems(raw) : raw
    return { filled: joined.trim() !== "", out: joined }
  })

  let at = 0
  const info = lines.map((pieces) => {
    const start = at
    const spots = pieces.filter((piece) => piece.kind === "spot")
    const fixed = pieces.map((piece) => {
      if (piece.kind === "text") {
        at += piece.text.length
        return piece.text
      }
      const range = shown.ranges[piece.index]
      at += range ? range.end - range.start : 0
      const own = status[piece.index]
      return own?.filled ? own.out : ""
    })
    const end = at
    at += 1
    const plain = pieces.flatMap((piece) =>
      piece.kind === "text" ? [piece.text] : []
    )
    return {
      start,
      end,
      out: fixed.join(""),
      spots: spots.map((piece) => piece.index),
      dropped:
        spots.length > 0 &&
        spots.every((piece) => !status[piece.index]?.filled),
      list: spots.some((piece) => Boolean(parsed.lists?.[piece.index])),
      label: spots.length === 0 && plain.join("").trimEnd().endsWith(":"),
    }
  })

  // A "Label:" line goes with the list under it when every item is dropped.
  const labelDropped = info.map((line, index) => {
    if (!line.label) return false
    let end = index + 1
    while (info[end]?.list) end++
    if (end === index + 1) return false
    return info.slice(index + 1, end).every((item) => item.dropped)
  })

  const dim = new Set<number>()
  const dimLines = (start: number, end: number) => {
    dim.add(start)
    for (let cut = shown.text.indexOf("\n", start); cut !== -1 && cut < end;) {
      dim.add(cut + 1)
      cut = shown.text.indexOf("\n", cut + 1)
    }
  }
  info.forEach((line, index) => {
    if (line.dropped || labelDropped[index]) {
      dimLines(line.start, line.end)
      return
    }
    // Empty items of a partly filled list: their lines go too.
    for (const spot of line.spots) {
      const range = shown.ranges[spot]
      const items = range?.list?.items ?? []
      items.forEach((item, position) => {
        if (item.end > item.start) return
        dim.add(position === 0 ? line.start : item.line)
      })
    }
  })

  const kept = info.filter(
    (line, index) => !line.dropped && !labelDropped[index]
  )
  return { text: tidyDescription(kept.map((line) => line.out).join("\n")), dim }
}

function planTitle(state: EditorState) {
  if (!state.attached.title) return state.text.title.trim()
  const parsed = state.parsed.title
  let text = ""
  parsed.fields.forEach((name, index) => {
    text += parsed.statics[index]
    const raw = state.values[name] ?? ""
    const value = state.listNames.has(name) ? joinItems(raw) : raw
    text += value.trim() === "" ? GAP : value
  })
  text += parsed.statics[parsed.fields.length]
  return tidyTitle(text)
}

/**
 * What an event saves: spots left empty are dropped with their lines (see
 * `planDescription`) and the title is cleaned around them. A title that ends
 * up empty falls back to `templateName`.
 */
export function finalize(state: EditorState, templateName = "") {
  return {
    title: planTitle(state) || templateName.trim(),
    description: planDescription(state).text,
  }
}

/** Start offsets, in the description shown, of the lines `finalize` drops. */
export function droppedLines(state: EditorState): ReadonlySet<number> {
  return planDescription(state).dim
}
