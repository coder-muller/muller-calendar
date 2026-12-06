import { commandSections, emptySections, eventRows, matchCommands, type Section } from "../build"
import type { ProtoData, Role } from "../data"
import { searchEvents } from "../engine"
import { PaletteHost, type VariantConfig } from "../palette-kit"

/**
 * "Grupos": results in quiet sections. "Ações" and "Configurações" hold at most
 * four commands each while typing; "Eventos" (and "Anteriores") hold the
 * events. The section with the best hit comes first.
 */

const CAP = 4
const UPCOMING = 5
const PAST = 3

const config: VariantConfig = {
  placeholder: "Pesquisar eventos e comandos",
  build(ctx) {
    if (ctx.query.trim() === "") return emptySections(ctx)

    const hits = searchEvents(ctx.data, ctx.query)
    const upcoming = hits.filter((h) => h.upcoming).slice(0, UPCOMING)
    const past = hits.filter((h) => !h.upcoming).slice(0, PAST)
    const best = Math.max(0, ...hits.map((h) => h.score))

    const blocks: { sections: Section[]; best: number; order: number }[] = []
    commandSections(matchCommands(ctx.query, ctx.role), CAP).forEach((section, i) => {
      blocks.push({ sections: [section], best: section.rows[0]!.score, order: i })
    })
    const events: Section[] = []
    if (upcoming.length > 0)
      events.push({ key: "events", label: "Eventos", rows: eventRows(ctx.data, upcoming) })
    if (past.length > 0)
      events.push({ key: "past", label: "Anteriores", rows: eventRows(ctx.data, past) })
    if (events.length > 0) blocks.push({ sections: events, best, order: 9 })

    return blocks.sort((a, b) => b.best - a.best || a.order - b.order).flatMap((b) => b.sections)
  },
}

export function GroupsVariant({ data, role }: { data: ProtoData; role: Role }) {
  return <PaletteHost data={data} role={role} config={config} />
}
