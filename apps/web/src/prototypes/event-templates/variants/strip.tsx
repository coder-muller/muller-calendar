import { useState, type ReactNode } from "react"
import { IconChevronDown, IconPlus, IconX } from "@tabler/icons-react"
import { AnimatePresence, MotionConfig, motion } from "motion/react"

import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@workspace/ui/components/command"
import {
  Drawer,
  DrawerContent,
  DrawerTitle,
} from "@workspace/ui/components/drawer"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@workspace/ui/components/popover"
import { cn } from "@workspace/ui/lib/utils"

import { CalendarDot } from "@/components/calendar/calendar-dot"
import { toast } from "@/lib/toast"

import type { SheetSlots, TemplateUiApi } from "../event-sheet"
import type { Template } from "../model"

/**
 * Variant 1, "Faixa": a row of the most used templates right under the
 * "Novo evento" label. Picking one prefills the form and the row collapses
 * into a quiet "Modelo: nome ×" pill (the chip itself morphs into it).
 */

const MAX_CHIPS = 6
const EASE = [0.23, 1, 0.32, 1] as const
const FADE = { duration: 0.18, ease: EASE }

const CHIP =
  "inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border bg-background/70 px-2.5 text-xs font-medium whitespace-nowrap text-foreground outline-none select-none focus-visible:ring-2 focus-visible:ring-ring/50 pointer-coarse:h-9 pointer-coarse:px-3 pointer-coarse:text-[13px] [@media(hover:hover)]:hover:bg-foreground/[0.05]"

const SWIPE_IGNORE = { "data-base-ui-swipe-ignore": "" } as const

function dotOf(api: TemplateUiApi, template: Template) {
  return api.allCalendars.find((item) => item.id === template.calendarId)
}

function TemplateDot({
  api,
  template,
}: {
  api: TemplateUiApi
  template: Template
}) {
  const calendar = dotOf(api, template)
  return calendar ? <CalendarDot color={calendar.color} /> : null
}

/** The searchable list of every template (↑↓ and Enter come from cmdk). */
function TemplateList({
  api,
  onPick,
}: {
  api: TemplateUiApi
  onPick: (template: Template) => void
}) {
  const ordered = api.templates.toSorted((a, b) => b.usageCount - a.usageCount)
  return (
    <Command
      loop
      className="rounded-xl p-1"
      filter={(value, search) =>
        value.toLowerCase().includes(search.toLowerCase().trim()) ? 1 : 0
      }
    >
      <CommandInput
        placeholder="Buscar modelo"
        aria-label="Buscar modelo"
        className="text-base md:text-sm"
      />
      <CommandList className="mt-1 max-h-72" {...SWIPE_IGNORE}>
        <CommandEmpty>Nenhum modelo encontrado</CommandEmpty>
        {ordered.map((template) => {
          const calendar = dotOf(api, template)
          return (
            <CommandItem
              key={template.id}
              value={`${template.name} ${calendar?.name ?? ""} ${template.id}`}
              onSelect={() => onPick(template)}
              className="min-h-9 gap-2 pointer-coarse:min-h-11"
            >
              <TemplateDot api={api} template={template} />
              <span className="min-w-0 flex-1 truncate">{template.name}</span>
              {calendar ? (
                <span className="max-w-[40%] truncate text-xs text-muted-foreground">
                  {calendar.name}
                </span>
              ) : null}
            </CommandItem>
          )
        })}
      </CommandList>
    </Command>
  )
}

/** "Todos os modelos": a popover on a desk, a nested drawer on a phone. */
function AllTemplates({ api }: { api: TemplateUiApi }) {
  const [open, setOpen] = useState(false)
  const pick = (template: Template) => {
    setOpen(false)
    api.apply(template)
  }
  const label = (
    <>
      Todos os modelos
      <IconChevronDown aria-hidden className="size-3.5 text-muted-foreground" />
    </>
  )

  if (api.mobile) {
    return (
      <>
        <motion.button
          type="button"
          layout="position"
          transition={FADE}
          whileTap={{ scale: 0.97 }}
          className={CHIP}
          onClick={() => setOpen(true)}
        >
          {label}
        </motion.button>
        <Drawer open={open} onOpenChange={setOpen} showSwipeHandle>
          <DrawerContent
            finalFocus={false}
            className="[--drawer-content-height:min(26rem,70dvh)] data-[swipe-axis=y]:[--drawer-content-max-height:70dvh]"
          >
            <DrawerTitle className="sr-only">Todos os modelos</DrawerTitle>
            <TemplateList api={api} onPick={pick} />
          </DrawerContent>
        </Drawer>
      </>
    )
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <motion.button
            type="button"
            layout="position"
            transition={FADE}
            whileTap={{ scale: 0.97 }}
            className={CHIP}
          />
        }
      >
        {label}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={6}
        finalFocus={false}
        className="w-80 gap-0 overflow-hidden rounded-xl p-0 duration-150 ease-out data-open:zoom-in-[.97] data-closed:zoom-out-[.97]"
      >
        <TemplateList api={api} onPick={pick} />
      </PopoverContent>
    </Popover>
  )
}

function Chip({ api, template }: { api: TemplateUiApi; template: Template }) {
  return (
    <motion.button
      type="button"
      layoutId={`template-${template.id}`}
      transition={FADE}
      initial={false}
      exit={{ opacity: 0 }}
      whileTap={{ scale: 0.97 }}
      title={template.name}
      className={cn(CHIP, "max-w-[12rem]")}
      onClick={() => api.apply(template)}
    >
      <TemplateDot api={api} template={template} />
      <span className="truncate">{template.name}</span>
    </motion.button>
  )
}

function Pill({ api, template }: { api: TemplateUiApi; template: Template }) {
  return (
    <motion.div
      layoutId={`template-${template.id}`}
      transition={FADE}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="inline-flex h-7 max-w-full min-w-0 shrink items-center gap-1.5 rounded-full bg-foreground/[0.06] pr-1 pl-2.5 text-xs text-muted-foreground pointer-coarse:h-9"
    >
      <TemplateDot api={api} template={template} />
      <span className="truncate">
        Modelo:{" "}
        <span className="font-medium text-foreground">{template.name}</span>
      </span>
      <motion.button
        type="button"
        aria-label="Desfazer modelo"
        title="Desfazer modelo"
        whileTap={{ scale: 0.9 }}
        className="flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/50 pointer-coarse:size-7 [@media(hover:hover)]:hover:bg-foreground/10 [@media(hover:hover)]:hover:text-foreground"
        onClick={api.clear}
      >
        <IconX aria-hidden className="size-3.5" />
      </motion.button>
    </motion.div>
  )
}

function Row({ children }: { children: ReactNode }) {
  return (
    <div className="-mx-4 sm:-mx-6">
      <div
        className="relative -my-1 flex [scrollbar-width:none] items-center gap-1.5 overflow-x-auto px-4 py-1 sm:px-6 [&::-webkit-scrollbar]:hidden"
        {...SWIPE_IGNORE}
      >
        {children}
      </div>
    </div>
  )
}

function Strip({ api }: { api: TemplateUiApi }) {
  const { templates, applied, hasTyped, canManage } = api
  const quick = templates
    .toSorted((a, b) => b.usageCount - a.usageCount)
    .slice(0, MAX_CHIPS)

  let content: ReactNode = null
  if (applied) {
    content = <Pill key="pill" api={api} template={applied} />
  } else if (templates.length > 0) {
    content = (
      <>
        {quick.map((template) => (
          <Chip key={template.id} api={api} template={template} />
        ))}
        {templates.length > MAX_CHIPS ? (
          <AllTemplates key="all" api={api} />
        ) : null}
      </>
    )
  } else if (canManage) {
    content = (
      <motion.button
        key="create"
        type="button"
        whileTap={{ scale: 0.97 }}
        className={cn(
          CHIP,
          "border-transparent bg-transparent text-muted-foreground"
        )}
        onClick={() => toast("Abriria a criação de um modelo")}
      >
        <IconPlus aria-hidden className="size-3.5" />
        Criar modelo
      </motion.button>
    )
  }

  const visible = content !== null && (applied !== null || !hasTyped)

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence initial={false}>
        {visible ? (
          <motion.div
            key="strip"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={FADE}
            className="overflow-hidden"
          >
            <Row>
              <AnimatePresence mode="popLayout" initial={false}>
                {content}
              </AnimatePresence>
            </Row>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </MotionConfig>
  )
}

export const strip: SheetSlots = { templateUi: Strip }
