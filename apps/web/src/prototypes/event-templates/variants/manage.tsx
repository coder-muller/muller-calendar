import { useMemo, useState } from "react"
import { AnimatePresence, motion, useReducedMotion } from "motion/react"
import {
  IconChevronRight,
  IconFileText,
  IconPlus,
  IconSearch,
} from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@workspace/ui/components/input-group"

import { CalendarDot } from "@/components/calendar/calendar-dot"
import { PageContainer } from "@/components/spaces/page-container"
import { PageHeader } from "@/components/spaces/page-header"
import { normalize } from "@/components/settings/members/format"
import { EASE_OUT_STRONG } from "@/lib/motion"
import { toast } from "@/lib/toast"

import type { ProtoData } from "../data"
import { writableCalendars } from "../data"
import {
  EditorShell,
  TemplateEditor,
  TemplatePeek,
  type Draft,
} from "../manage/editor"
import { ChipText, fieldCountLabel, fieldsOf } from "../manage/parts"
import { SettingsShell } from "../manage/settings-shell"
import type { Template } from "../model"

/**
 * Variant 4, "Gerenciar": Configurações › Modelos, built from the anatomy of
 * Configurações › Membros: header with one primary action, a section with a
 * mono count and a search box past six rows, one bordered card of 64px rows,
 * and a right sheet (bottom drawer on a phone) to open a row. Edits live in
 * this component's state only.
 */

const SEARCH_FROM = 6

type Target = { kind: "new" } | { kind: "edit"; id: string }

const ROW =
  "flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left sm:px-5 md:gap-3.5"

export function ManagePage({ data }: { data: ProtoData }) {
  const reduce = useReducedMotion() ?? false
  const [templates, setTemplates] = useState(data.templates)
  const [query, setQuery] = useState("")
  // The sheet keeps its target while it closes, so the content does not
  // vanish mid-exit; `open` drives the container.
  const [target, setTarget] = useState<Target | null>(null)
  const [open, setOpen] = useState(false)

  const calendars = data.calendars
  const writable = useMemo(() => writableCalendars(calendars), [calendars])
  const sorted = useMemo(
    () => templates.toSorted((a, b) => a.name.localeCompare(b.name, "pt-BR")),
    [templates]
  )
  const term = normalize(query)
  const searching = term !== ""
  const shown = searching
    ? sorted.filter(
        (item) =>
          normalize(item.name).includes(term) ||
          normalize(item.title).includes(term)
      )
    : sorted

  const editing =
    target?.kind === "edit"
      ? (templates.find((item) => item.id === target.id) ?? null)
      : null

  function openTarget(next: Target) {
    setTarget(next)
    setOpen(true)
  }

  function save(draft: Draft) {
    if (target?.kind === "edit") {
      setTemplates((list) =>
        list.map((item) =>
          item.id === target.id ? { ...item, ...draft } : item
        )
      )
      toast("Modelo salvo.")
    } else {
      setTemplates((list) => [
        ...list,
        { id: `new-${Date.now()}`, usageCount: 0, ...draft },
      ])
      toast("Modelo criado.")
    }
    setOpen(false)
  }

  function remove() {
    if (target?.kind === "edit") {
      const id = target.id
      setTemplates((list) => list.filter((item) => item.id !== id))
      toast("Modelo excluído.")
    }
    setOpen(false)
  }

  const defaultCalendarId =
    writable.find((item) => item.id === data.defaultCalendarId)?.id ??
    writable[0]?.id ??
    ""

  const sheetTitle =
    target?.kind === "new"
      ? "Novo modelo"
      : data.canManage
        ? `Editar ${editing?.name ?? "modelo"}`
        : (editing?.name ?? "Modelo")

  return (
    <SettingsShell>
      <PageContainer>
        <PageHeader
          title="Modelos"
          description="Modelos deixam eventos que se repetem prontos em dois toques."
          actions={
            data.canManage ? (
              <Button
                className="max-md:h-11"
                onClick={() => openTarget({ kind: "new" })}
              >
                <IconPlus aria-hidden />
                Novo modelo
              </Button>
            ) : null
          }
        />

        <section
          aria-labelledby="templates-title"
          className="flex flex-col gap-2.5"
        >
          <div className="flex min-h-9 items-center justify-between gap-4 px-0.5">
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
            aria-label="Modelos do espaço"
            className="relative divide-y overflow-hidden rounded-xl border bg-card text-card-foreground"
          >
            <AnimatePresence
              initial={false}
              mode="popLayout"
              custom={searching}
            >
              {shown.map((template) => (
                <TemplateRow
                  key={template.id}
                  template={template}
                  calendar={calendars.find(
                    (item) => item.id === template.calendarId
                  )}
                  instant={searching}
                  reduce={reduce}
                  onOpen={() => openTarget({ kind: "edit", id: template.id })}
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
                    {data.canManage
                      ? "Um modelo guarda o calendário, o título e a descrição de um evento que se repete. Ex.: Audiência — {Cliente}."
                      : "Quando alguém criar modelos para o espaço, eles aparecem aqui."}
                  </p>
                </div>
                {data.canManage ? (
                  <Button
                    variant="outline"
                    className="max-md:h-11"
                    onClick={() => openTarget({ kind: "new" })}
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
      </PageContainer>

      {target && (target.kind === "new" || editing) ? (
        <EditorShell
          open={open}
          onOpenChange={setOpen}
          onClosed={() => setTarget(null)}
          title={sheetTitle}
          description="Calendário, título e descrição de um evento que se repete."
        >
          {data.canManage ? (
            <TemplateEditor
              key={target.kind === "edit" ? target.id : "new"}
              template={editing}
              calendars={
                editing && !writable.some((c) => c.id === editing.calendarId)
                  ? calendars.filter(
                      (c) => c.id === editing.calendarId || c.access === "write"
                    )
                  : writable
              }
              defaultCalendarId={defaultCalendarId}
              onSave={save}
              onDelete={remove}
              onCancel={() => setOpen(false)}
            />
          ) : editing ? (
            <TemplatePeek
              template={editing}
              calendar={calendars.find(
                (item) => item.id === editing.calendarId
              )}
              onClose={() => setOpen(false)}
            />
          ) : null}
        </EditorShell>
      ) : null}
    </SettingsShell>
  )
}

function TemplateRow({
  template,
  calendar,
  instant,
  reduce,
  onOpen,
}: {
  template: Template
  calendar: ProtoData["calendars"][number] | undefined
  instant: boolean
  reduce: boolean
  onOpen: () => void
}) {
  const count = fieldsOf(template).length
  return (
    <motion.li
      layout={reduce || instant ? false : "position"}
      transition={{ layout: { duration: 0.22, ease: EASE_OUT_STRONG } }}
      custom={instant}
      variants={{
        hidden: reduce ? { opacity: 0 } : { opacity: 0, height: 0 },
        show: {
          opacity: 1,
          height: "auto",
          transition: { duration: 0.18, ease: "easeOut" },
        },
        exit: (skip: boolean) =>
          skip
            ? { opacity: 0, transition: { duration: 0 } }
            : {
                opacity: 0,
                ...(reduce ? {} : { scale: 0.98 }),
                transition: { duration: 0.16, ease: EASE_OUT_STRONG },
              },
      }}
      initial="hidden"
      animate="show"
      exit="exit"
      className="overflow-hidden bg-card"
    >
      <button
        type="button"
        onClick={onOpen}
        aria-haspopup="dialog"
        className={`${ROW} cursor-pointer transition-colors duration-150 outline-none [-webkit-tap-highlight-color:transparent] hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset active:bg-muted/70`}
      >
        {calendar ? (
          <CalendarDot color={calendar.color} />
        ) : (
          <span aria-hidden className="size-2.5 shrink-0" />
        )}
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-medium">{template.name}</span>
          <span className="truncate text-[13px] leading-5 text-muted-foreground">
            <ChipText text={template.title} />
          </span>
        </span>
        <span className="shrink-0 text-[13px] text-muted-foreground tabular-nums max-sm:hidden">
          {fieldCountLabel(count)}
        </span>
        <IconChevronRight
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground/60"
        />
      </button>
    </motion.li>
  )
}
