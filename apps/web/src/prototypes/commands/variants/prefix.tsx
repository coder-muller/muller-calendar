import { commandSections, emptySections, eventRows, matchCommands, type Section } from "../build"
import type { ProtoData, Role } from "../data"
import { searchEvents } from "../engine"
import { PaletteHost, type VariantConfig } from "../palette-kit"

/**
 * "Prefixo": typing searches events, as today. When a command matches strongly
 * (every word starts a word of its label) one quiet row at the top offers
 * "N comandos para “…”"; Enter or a click on it, or typing ">" first, enters
 * command mode (a "Comandos" chip, grouped commands). Backspace on an empty
 * input leaves it.
 */

const LIMIT = 8

const config: VariantConfig = {
  placeholder: "Pesquisar eventos ou > comandos",
  gtPrefix: true,
  build(ctx) {
    if (ctx.query.trim() === "") return emptySections(ctx)

    const matches = matchCommands(ctx.query, ctx.role)
    const sections: Section[] = []
    if (matches.some((m) => m.strong)) {
      sections.push({
        key: "hint",
        rows: [{ kind: "hint", key: "hint", count: matches.length, query: ctx.query, score: 0 }],
      })
    }
    const hits = searchEvents(ctx.data, ctx.query).slice(0, LIMIT)
    const upcoming = hits.filter((h) => h.upcoming)
    const past = hits.filter((h) => !h.upcoming)
    if (upcoming.length > 0) sections.push({ key: "events", rows: eventRows(ctx.data, upcoming) })
    if (past.length > 0) sections.push({ key: "past", label: "Anteriores", rows: eventRows(ctx.data, past) })
    return sections
  },
  commandMode: (ctx) => commandSections(matchCommands(ctx.query, ctx.role), Infinity),
}

export function PrefixVariant({ data, role }: { data: ProtoData; role: Role }) {
  return <PaletteHost data={data} role={role} config={config} />
}
