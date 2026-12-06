import { commandRow, emptySections, eventRows, matchCommands, type RowModel } from "../build"
import type { ProtoData, Role } from "../data"
import { searchEvents } from "../engine"
import { PaletteHost, type VariantConfig } from "../palette-kit"

/**
 * "Mesclada": one ranked list, no headings. Commands and events compete on one
 * score (label start > word start > inside a word); a short query (three
 * characters or less) tips ties towards commands. Settings carry their place
 * right after the label: "Feriados · Espaço".
 */

const LIMIT = 10

const config: VariantConfig = {
  placeholder: "Pesquisar eventos e comandos",
  build(ctx) {
    if (ctx.query.trim() === "") return emptySections(ctx)

    const boost = ctx.query.trim().length <= 3 ? 40 : 0
    const commands = matchCommands(ctx.query, ctx.role).map((m) => commandRow(m, "inline", boost))
    const events = eventRows(ctx.data, searchEvents(ctx.data, ctx.query).slice(0, 40))
    // Stable sort: on equal scores commands first, events by date (upcoming before past).
    const rows: RowModel[] = [...commands, ...events].sort((a, b) => b.score - a.score)
    return [{ key: "all", rows: rows.slice(0, LIMIT) }]
  },
}

export function MergedVariant({ data, role }: { data: ProtoData; role: Role }) {
  return <PaletteHost data={data} role={role} config={config} />
}
