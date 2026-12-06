import { IconDeviceDesktop, IconMoon, IconSun, type Icon } from "@tabler/icons-react"

import {
  COMMANDS,
  THEME_OPTIONS,
  allowed,
  foldedCommand,
  suggestions,
  type Command,
  type PageId,
  type ThemeChoice,
} from "./commands"
import type { ProtoCalendar, ProtoData, ProtoEvent, ProtoSpace, Role } from "./data"
import { fold, matchText, terms, type EventHit, type Range } from "./engine"

/** Shared row and section builders; each variant arranges them its own way. */

export type PagePageId = PageId | "commands"

export type RowModel =
  | {
      kind: "event"
      key: string
      hit: EventHit
      calendar: ProtoCalendar
      score: number
    }
  | {
      kind: "command"
      key: string
      command: Command
      ranges: Range[]
      score: number
      /** Where the settings breadcrumb goes: after the label, or at the right edge. */
      crumb: "inline" | "right"
    }
  | {
      kind: "option"
      key: string
      label: string
      ranges: Range[]
      checked: boolean
      icon?: Icon
      initial?: string
      value: string
      score: number
    }
  | { kind: "hint"; key: string; count: number; query: string; score: number }

export type Section = { key: string; label?: string; rows: RowModel[] }

export type BuildCtx = {
  data: ProtoData
  role: Role
  /** What is typed, untrimmed. */
  query: string
  recents: string[]
  theme: ThemeChoice
  spaceId: string
}

/* ----------------------------------------------------------------- events */

const calendarOf = new WeakMap<ProtoData, Map<string, ProtoCalendar>>()

function calendars(data: ProtoData) {
  let map = calendarOf.get(data)
  if (!map) {
    map = new Map(data.calendars.map((c) => [c.id, c]))
    calendarOf.set(data, map)
  }
  return map
}

export function eventRow(data: ProtoData, hit: EventHit, prefix = "e"): RowModel | null {
  const calendar = calendars(data).get(hit.event.calendarId)
  if (!calendar) return null
  return { kind: "event", key: `${prefix}-${hit.event.id}`, hit, calendar, score: hit.score }
}

export function eventRows(data: ProtoData, hits: EventHit[]) {
  return hits.flatMap((hit) => eventRow(data, hit) ?? [])
}

function recentHit(data: ProtoData, event: ProtoEvent): EventHit {
  return {
    event,
    upcoming: event.end.getTime() > data.today.getTime(),
    score: 0,
    titleRanges: [],
  }
}

/* --------------------------------------------------------------- commands */

export type CommandMatch = { command: Command; score: number; ranges: Range[]; strong: boolean }

/** Every allowed command that matches, best first (catalogue order breaks ties). */
export function matchCommands(query: string, role: Role): CommandMatch[] {
  const words = terms(query)
  const pool = COMMANDS.filter((c) => allowed(c, role))
  if (words.length === 0) {
    return pool.map((command) => ({ command, score: 0, ranges: [], strong: false }))
  }
  const out: CommandMatch[] = []
  for (const command of pool) {
    const f = foldedCommand(command)
    const m = matchText(words, f.label, f.keys)
    if (m) out.push({ command, score: m.score, ranges: m.ranges, strong: m.strong })
  }
  return out.sort((a, b) => b.score - a.score)
}

export function commandRow(m: CommandMatch, crumb: "inline" | "right", boost = 0): RowModel {
  return {
    kind: "command",
    key: `c-${m.command.id}`,
    command: m.command,
    ranges: m.ranges,
    score: m.score + boost,
    crumb,
  }
}

const isSetting = (c: Command) => c.group === "settings" || c.group === "sensitive"

/** "Ações" and "Configurações", the one holding the best hit first. */
export function commandSections(matches: CommandMatch[], cap: number): Section[] {
  const actions = matches.filter((m) => !isSetting(m.command))
  const settings = matches.filter((m) => isSetting(m.command))
  const out: { section: Section; best: number; order: number }[] = []
  const add = (key: string, label: string, list: CommandMatch[], order: number) => {
    if (list.length === 0) return
    out.push({
      section: {
        key,
        label,
        rows: list.slice(0, cap).map((m) => commandRow(m, "right")),
      },
      best: list[0]!.score,
      order,
    })
  }
  add("actions", "Ações", actions, 0)
  add("settings", "Configurações", settings, 1)
  return out.sort((a, b) => b.best - a.best || a.order - b.order).map((o) => o.section)
}

/** The "Recentes" and "Sugestões" every variant shows before anything is typed. */
export function emptySections(ctx: BuildCtx): Section[] {
  const byId = new Map(ctx.data.events.map((e) => [e.id, e]))
  const recents = ctx.recents
    .flatMap((id) => {
      const event = byId.get(id)
      return event ? (eventRow(ctx.data, recentHit(ctx.data, event), "r") ?? []) : []
    })
    .slice(0, 4)
  const out: Section[] = []
  if (recents.length > 0) out.push({ key: "recents", label: "Recentes", rows: recents })
  out.push({
    key: "suggestions",
    label: "Sugestões",
    rows: suggestions(ctx.role).map((command) =>
      commandRow({ command, score: 0, ranges: [], strong: false }, "right")
    ),
  })
  return out
}

/* ------------------------------------------------------------- sub-pages */

const THEME_ICONS: Record<ThemeChoice, Icon> = {
  light: IconSun,
  dark: IconMoon,
  system: IconDeviceDesktop,
}

function initialOf(name: string) {
  return (Array.from(name.trim())[0] ?? "?").toUpperCase()
}

export function pageSections(page: PageId, ctx: BuildCtx): Section[] {
  const words = terms(ctx.query)
  const rows: RowModel[] = []
  if (page === "theme") {
    for (const option of THEME_OPTIONS) {
      const m = words.length > 0 ? matchText(words, fold(option.label), []) : { score: 0, ranges: [] }
      if (!m) continue
      rows.push({
        kind: "option",
        key: `theme-${option.id}`,
        label: option.label,
        ranges: m.ranges,
        checked: ctx.theme === option.id,
        icon: THEME_ICONS[option.id],
        value: option.id,
        score: m.score,
      })
    }
  } else {
    for (const space of ctx.data.spaces) {
      const m = words.length > 0 ? matchText(words, fold(space.name), []) : { score: 0, ranges: [] }
      if (!m) continue
      rows.push(spaceRow(space, ctx.spaceId, m))
    }
  }
  if (words.length > 0) rows.sort((a, b) => b.score - a.score)
  return rows.length > 0 ? [{ key: page, rows }] : []
}

function spaceRow(space: ProtoSpace, spaceId: string, m: { score: number; ranges: Range[] }): RowModel {
  return {
    kind: "option",
    key: `space-${space.id}`,
    label: space.name,
    ranges: m.ranges,
    checked: space.id === spaceId,
    initial: initialOf(space.name),
    value: space.id,
    score: m.score,
  }
}

export const PAGE_META: Record<PagePageId, { chip: string; placeholder: string }> = {
  theme: { chip: "Tema", placeholder: "Escolher tema" },
  space: { chip: "Espaço", placeholder: "Buscar espaço" },
  commands: { chip: "Comandos", placeholder: "Buscar comandos" },
}
