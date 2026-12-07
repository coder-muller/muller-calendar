/*
 * The features as a bento: eight cells of different sizes, each a small
 * film over a line of text. No cell has an entrance of its own; each film
 * starts when its cell is a third on screen and pauses when it leaves (see
 * use-loop.ts). So the grid is still on arrival and comes alive where the
 * visitor is looking, one cell at a time, never all at once on cue.
 *
 *   lg (12 cols)   Acesso 6 · Busca 3 · Histórico 3
 *                  Exportar 3 · Feriados 6 · Passkey 3
 *                  Recorrência 6 · Cores vivas 6
 *   md (2 cols)    Acesso and Cores vivas span both; the rest pair up
 *   phone          one column, in reading order
 */
import { useRef, type ComponentType } from "react"

import { cn } from "@workspace/ui/lib/utils"

import {
  AccessArt,
  ExportArt,
  HistoryArt,
  HolidaysArt,
  PasskeyArt,
  RecurrenceArt,
  SearchArt,
  VividArt,
} from "./bento-art"
import { usePlaying } from "./use-loop"

function Cell({
  title,
  body,
  className,
  art: Art,
}: {
  title: string
  body: string
  className?: string
  art: ComponentType<{ playing: boolean }>
}) {
  const ref = useRef<HTMLLIElement>(null)
  const playing = usePlaying(ref)
  return (
    <li
      ref={ref}
      className={cn(
        "flex min-w-0 flex-col overflow-hidden rounded-[18px] border border-border bg-card text-card-foreground",
        className
      )}
    >
      <div
        aria-hidden
        inert
        className="relative h-[220px] overflow-hidden bg-muted/40 select-none sm:h-[236px]"
      >
        <Art playing={playing} />
      </div>
      <div className="flex flex-col gap-1 border-t border-border p-5 sm:p-6">
        <h3 className="text-[15px] leading-6 font-medium">{title}</h3>
        <p className="max-w-[34rem] text-sm leading-relaxed text-pretty text-muted-foreground">
          {body}
        </p>
      </div>
    </li>
  )
}

export function Bento() {
  return (
    <section
      aria-labelledby="recursos-title"
      className="px-[max(1rem,env(safe-area-inset-left))] py-20 pr-[max(1rem,env(safe-area-inset-right))] sm:py-28"
    >
      <div className="mx-auto max-w-[1080px]">
        <header className="flex max-w-[40rem] flex-col gap-4">
          <h2
            id="recursos-title"
            className="font-display text-[clamp(2rem,4.6vw,3.25rem)] leading-[1.06] font-semibold tracking-[-0.025em] text-balance"
          >
            Tudo o que a agenda de uma equipe pede.
          </h2>
          <p className="max-w-[32rem] text-base leading-relaxed text-pretty text-muted-foreground sm:text-[17px]">
            Quem vê o quê, o que mudou e quando, e a semana no formato que o
            cliente quer receber.
          </p>
        </header>

        <ul className="mt-10 grid gap-3 sm:mt-14 md:grid-cols-2 lg:grid-cols-12">
          <Cell
            className="md:col-span-2 lg:col-span-6"
            title="Acesso por membro"
            body="Para cada calendário, escolha quem cria eventos, quem só vê e para quem ele nem existe."
            art={AccessArt}
          />
          <Cell
            className="lg:col-span-3"
            title="Busca em tudo"
            body="Títulos, descrições e links de todos os calendários, a um ⌘K de distância."
            art={SearchArt}
          />
          <Cell
            className="lg:col-span-3"
            title="Histórico de cada evento"
            body="Quem mudou, quando e o que era antes."
            art={HistoryArt}
          />
          <Cell
            className="lg:col-span-3"
            title="PDF, Excel e Word"
            body="Exporte a semana como agenda ou tabela, gerada no navegador."
            art={ExportArt}
          />
          <Cell
            className="lg:col-span-6"
            title="Feriados nacionais"
            body="Os feriados do Brasil chegam prontos em cada espaço novo, e você liga ou desliga nas configurações."
            art={HolidaysArt}
          />
          <Cell
            className="lg:col-span-3"
            title="Entrar com passkey"
            body="Sem senha para lembrar: Touch ID, Face ID ou o celular."
            art={PasskeyArt}
          />
          <Cell
            className="lg:col-span-6"
            title="Eventos que se repetem"
            body="Todo dia, toda semana, todo mês ou todo ano. Ao editar, mude só este, os próximos ou todos."
            art={RecurrenceArt}
          />
          <Cell
            className="md:col-span-2 lg:col-span-6"
            title="Cores vivas"
            body="Tons mais firmes para separar os calendários de relance, para quem prefere."
            art={VividArt}
          />
        </ul>
      </div>
    </section>
  )
}
