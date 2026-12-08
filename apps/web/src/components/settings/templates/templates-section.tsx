import { useMemo, useState, type Ref } from "react"
import { AnimatePresence, useReducedMotion } from "motion/react"
import { IconFileText, IconSearch } from "@tabler/icons-react"
import type { CalendarColor } from "api/calendar-shared"

import { Button } from "@workspace/ui/components/button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@workspace/ui/components/input-group"

import { normalize } from "@/components/settings/members/format"
import type { Template } from "@/lib/templates/types"

import { TemplateRow } from "./template-row"
import { templateRowVariants } from "./row-motion"

/** Below this, a search box is more noise than help. */
const SEARCH_FROM = 6

const byName = (a: Template, b: Template) =>
  a.name.localeCompare(b.name, "pt-BR")

export function TemplatesSection({
  templates,
  colors,
  canCreate,
  listRef,
  registerButton,
  onOpen,
  onCreate,
  onIntent,
}: {
  templates: readonly Template[]
  /** Calendar colour by calendar id. */
  colors: ReadonlyMap<string, CalendarColor>
  canCreate: boolean
  listRef: Ref<HTMLUListElement>
  registerButton: (id: string, node: HTMLButtonElement | null) => void
  onOpen: (id: string) => void
  onCreate: () => void
  /** Hover or focus on a control that opens the panel. */
  onIntent: () => void
}) {
  const reduce = useReducedMotion() ?? false
  const variants = useMemo(() => templateRowVariants(reduce), [reduce])
  const [query, setQuery] = useState("")

  const sorted = useMemo(() => templates.toSorted(byName), [templates])
  const term = normalize(query)
  const searching = term !== ""
  const shown = useMemo(
    () =>
      searching
        ? sorted.filter(
            (item) =>
              normalize(item.name).includes(term) ||
              normalize(item.title).includes(term)
          )
        : sorted,
    [sorted, searching, term]
  )

  return (
    <section
      aria-labelledby="templates-title"
      className="flex flex-col gap-2.5"
    >
      <div className="flex min-h-11 items-center justify-between gap-4 px-0.5 md:min-h-9">
        <h2
          id="templates-title"
          tabIndex={-1}
          className="text-sm font-medium outline-none"
        >
          Modelos do espaço{" "}
          <span className="ml-1 font-mono text-xs font-normal text-muted-foreground tabular-nums">
            {templates.length}
          </span>
        </h2>
        {templates.length > SEARCH_FROM || query !== "" ? (
          <InputGroup className="max-w-56 max-md:h-11">
            <InputGroupAddon>
              <IconSearch aria-hidden />
            </InputGroupAddon>
            <InputGroupInput
              type="search"
              value={query}
              placeholder="Buscar"
              aria-label="Buscar modelos por nome ou título"
              autoComplete="off"
              className="max-md:text-base"
              onChange={(event) => setQuery(event.target.value)}
            />
          </InputGroup>
        ) : null}
      </div>

      <ul
        ref={listRef}
        tabIndex={-1}
        aria-label="Modelos do espaço"
        className="relative divide-y overflow-hidden rounded-xl border bg-card text-card-foreground outline-none"
      >
        <AnimatePresence initial={false} mode="popLayout" custom={searching}>
          {shown.map((template) => (
            <TemplateRow
              key={template.id}
              template={template}
              color={
                template.calendarId
                  ? (colors.get(template.calendarId) ?? null)
                  : null
              }
              instant={searching}
              reduce={reduce}
              variants={variants}
              registerButton={registerButton}
              onOpen={onOpen}
            />
          ))}
        </AnimatePresence>
        {templates.length === 0 ? (
          <li className="flex flex-col items-center gap-3 px-6 py-12 text-center">
            <span className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <IconFileText aria-hidden className="size-5" />
            </span>
            <div className="flex flex-col gap-1">
              <p className="text-sm font-medium">Nenhum modelo ainda</p>
              <p className="max-w-xs text-sm text-pretty text-muted-foreground">
                {canCreate
                  ? "Um modelo guarda o calendário, o título e a descrição de um evento que se repete. Ex.: Audiência — {Cliente}."
                  : "Quando alguém criar modelos para o espaço, eles aparecem aqui."}
              </p>
            </div>
            {canCreate ? (
              <Button
                variant="outline"
                className="max-md:h-11"
                onClick={onCreate}
                onPointerEnter={onIntent}
                onFocus={onIntent}
              >
                Criar primeiro modelo
              </Button>
            ) : null}
          </li>
        ) : null}
      </ul>

      {searching && shown.length === 0 && templates.length > 0 ? (
        <output className="block py-6 text-center text-sm text-muted-foreground">
          Nenhum modelo encontrado para “{query.trim()}”.
        </output>
      ) : null}
    </section>
  )
}
