import { useId, useMemo, useState } from "react"
import { AnimatePresence, m, useReducedMotion } from "motion/react"
import {
  brazilHolidays,
  HOLIDAY_CATEGORIES,
  HOLIDAY_CATEGORY_INFO,
  HOLIDAYS_CALENDAR_COLOR,
  HOLIDAYS_CALENDAR_NAME,
  DEFAULT_HOLIDAY_CATEGORIES,
  type Holiday,
  type HolidayCategory,
} from "api/holidays"

import { Button } from "@workspace/ui/components/button"
import { Checkbox } from "@workspace/ui/components/checkbox"
import { Skeleton } from "@workspace/ui/components/skeleton"
import { Switch } from "@workspace/ui/components/switch"
import { cn } from "@workspace/ui/lib/utils"

import {
  LAYOUT_TRANSITION,
  rowVariants,
} from "@/components/settings/members/row-motion"
import { SettingsGroup, SettingsRow } from "@/components/settings/settings-rows"
import {
  useHolidaySettings,
  useUpdateHolidaySettings,
  type HolidaySettings,
} from "@/lib/calendar/holidays"
import { calendarColorStyle } from "@/lib/calendar/colors"
import { EASE_OUT_STRONG } from "@/lib/motion"

/** How many upcoming dates the preview lists: enough to see each category. */
const PREVIEW_COUNT = 4
// Two lines of text plus padding: the longest names ("Dia Nacional de Zumbi e
// da Consciência Negra") wrap on a phone, and the list keeps room for that.
const PREVIEW_ROW_HEIGHT = "2.25rem"
const PREVIEW_ROW_RESERVED = "3rem"

const dateFormat = new Intl.DateTimeFormat("pt-BR", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
})

/** "2026-04-03" as "sex., 3 de abr.", without the host's timezone in play. */
function formatHolidayDate(date: string): string {
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number)
  return dateFormat.format(new Date(Date.UTC(year, month - 1, day)))
}

function localDay(now: Date): string {
  const month = String(now.getMonth() + 1).padStart(2, "0")
  const day = String(now.getDate()).padStart(2, "0")
  return `${now.getFullYear()}-${month}-${day}`
}

/** The next dates (today included) of the chosen categories, this year on. */
function upcoming(categories: readonly HolidayCategory[], now: Date) {
  const today = localDay(now)
  const year = now.getFullYear()
  return [...brazilHolidays(year), ...brazilHolidays(year + 1)]
    .filter(
      (holiday) =>
        holiday.date >= today && categories.includes(holiday.category)
    )
    .slice(0, PREVIEW_COUNT)
    .map((holiday) => ({ holiday, today: holiday.date === today }))
}

function Preview({ categories }: { categories: readonly HolidayCategory[] }) {
  const reduce = useReducedMotion() ?? false
  const variants = useMemo(() => rowVariants(reduce), [reduce])
  const dot = calendarColorStyle(HOLIDAYS_CALENDAR_COLOR).dot
  // Read once on mount: day granularity is plenty for a settings screen.
  const [now] = useState(() => new Date())
  const items = useMemo(() => upcoming(categories, now), [categories, now])

  return (
    <div className="border-t px-4 py-4 sm:px-5">
      <h3 className="text-xs font-medium text-muted-foreground">
        Próximas datas
      </h3>
      <ul
        aria-label="Próximas datas dos feriados escolhidos"
        // Always the height of a full list, so choosing fewer categories
        // never pulls what is below upward.
        style={{
          minHeight: `calc(${PREVIEW_COUNT} * ${PREVIEW_ROW_RESERVED})`,
        }}
        className="relative mt-1.5 flex flex-col"
      >
        <AnimatePresence initial={false} mode="popLayout" custom={false}>
          {items.map(({ holiday, today }) => (
            <PreviewRow
              key={holiday.id}
              holiday={holiday}
              today={today}
              dot={dot}
              reduce={reduce}
              variants={variants}
            />
          ))}
        </AnimatePresence>
      </ul>
    </div>
  )
}

function PreviewRow({
  holiday,
  today,
  dot,
  reduce,
  variants,
}: {
  holiday: Holiday
  today: boolean
  dot: string
  reduce: boolean
  variants: ReturnType<typeof rowVariants>
}) {
  return (
    <m.li
      layout={reduce ? false : "position"}
      transition={LAYOUT_TRANSITION}
      variants={variants}
      initial="hidden"
      animate="show"
      exit="exit"
      style={{ minHeight: PREVIEW_ROW_HEIGHT }}
      className="flex items-center gap-3 py-1 text-sm"
    >
      <span aria-hidden className={cn("size-2 shrink-0 rounded-full", dot)} />
      <span className="w-28 shrink-0 text-muted-foreground tabular-nums">
        {today ? "Hoje" : formatHolidayDate(holiday.date)}
      </span>
      <span className="line-clamp-2 min-w-0 flex-1 text-pretty">
        {holiday.name}
      </span>
    </m.li>
  )
}

function CategoryRow({
  category,
  checked,
  locked,
  disabled,
  describedBy,
  onChange,
}: {
  category: HolidayCategory
  checked: boolean
  /** The only one left: it cannot be unchecked. */
  locked: boolean
  disabled: boolean
  describedBy: string
  onChange: (checked: boolean) => void
}) {
  const info = HOLIDAY_CATEGORY_INFO[category]
  const checkboxId = useId()
  const titleId = useId()
  const descriptionId = useId()

  return (
    <label
      htmlFor={checkboxId}
      className={cn(
        "flex min-h-14 items-start gap-3 px-4 py-3.5 transition-colors duration-150 sm:px-5",
        disabled || locked
          ? "cursor-default"
          : "cursor-pointer hover:bg-muted/40 active:bg-muted/60"
      )}
    >
      <Checkbox
        id={checkboxId}
        checked={checked}
        disabled={disabled || locked}
        aria-labelledby={titleId}
        aria-describedby={
          locked && !disabled
            ? `${descriptionId} ${describedBy}`
            : descriptionId
        }
        onCheckedChange={(next) => onChange(next)}
        className="mt-0.5 size-[18px] rounded-[5px]"
      />
      <span className="min-w-0 flex-1">
        <span id={titleId} className="block text-sm font-medium">
          {info.label}
        </span>
        <span
          id={descriptionId}
          className="mt-0.5 block text-[13px] text-pretty text-muted-foreground"
        >
          {info.description}
        </span>
      </span>
    </label>
  )
}

/** Same silhouette as the loaded section, so nothing jumps when it arrives. */
export function HolidaysSkeleton() {
  return (
    <output aria-busy="true" className="flex flex-col">
      <span className="sr-only">Carregando</span>
      <Skeleton className="mb-2.5 h-5 w-16" />
      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="flex min-h-17 items-center gap-3 px-4 py-4 sm:gap-6 sm:px-5">
          <div className="grid flex-1 gap-2">
            <Skeleton className="h-4 w-40 max-w-full" />
            <Skeleton className="h-3.5 w-64 max-w-full" />
          </div>
          <Skeleton className="h-[18px] w-8 rounded-full" />
        </div>
      </div>
    </output>
  )
}

/**
 * The space's Brazilian holidays: one switch, and, once on, which kinds of
 * dates to include, with the next few so people see what they get. It saves
 * at once. Unchecking the last category is not offered: turning everything
 * off is what the switch is for, and the note under the list says so.
 */
export function HolidaysSection({ canEdit }: { canEdit: boolean }) {
  const query = useHolidaySettings()
  const update = useUpdateHolidaySettings()
  const reduce = useReducedMotion() ?? false
  const titleId = useId()
  const noteId = useId()
  const settings = query.data

  function save(next: HolidaySettings) {
    update.mutate(next)
  }

  if (!settings) {
    if (!query.isError) return <HolidaysSkeleton />
    return (
      <SettingsGroup heading="Feriados">
        <SettingsRow
          label="Não foi possível carregar os feriados."
          description="Verifique a conexão e tente de novo."
        >
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="h-11 rounded-lg sm:h-10"
            onClick={() => void query.refetch()}
          >
            Tentar de novo
          </Button>
        </SettingsRow>
      </SettingsGroup>
    )
  }

  // Never send an empty list when switching on: fall back to the defaults.
  const kept: HolidayCategory[] =
    settings.categories.length > 0
      ? settings.categories
      : [...DEFAULT_HOLIDAY_CATEGORIES]
  const onlyOne = settings.categories.length === 1

  function toggleCategory(category: HolidayCategory, checked: boolean) {
    const next = HOLIDAY_CATEGORIES.filter((item) =>
      item === category ? checked : kept.includes(item)
    )
    if (next.length === 0) return
    save({ enabled: true, categories: next })
  }

  return (
    <SettingsGroup heading="Feriados">
      {/* One child, so the hairline above the panel is the panel's own and
          never appears ahead of it. */}
      <div>
        <SettingsRow
          inline
          label={<span id={titleId}>{HOLIDAYS_CALENDAR_NAME}</span>}
          description={
            canEdit
              ? "Um calendário compartilhado com todo o espaço. Cada pessoa ainda pode ocultá-lo na barra lateral."
              : "Um calendário compartilhado com todo o espaço. Só quem pode editar o espaço liga ou desliga os feriados."
          }
        >
          <Switch
            checked={settings.enabled}
            disabled={!canEdit}
            aria-labelledby={titleId}
            onCheckedChange={(next) =>
              save({ enabled: next, categories: kept })
            }
            className="after:-inset-y-3.5"
          />
        </SettingsRow>

        <AnimatePresence initial={false}>
          {settings.enabled ? (
            <m.div
              key="panel"
              initial={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
              transition={{ duration: 0.22, ease: EASE_OUT_STRONG }}
              className="overflow-hidden"
            >
              <fieldset className="m-0 min-w-0 border-0 border-t p-0">
                <legend className="sr-only">Que datas incluir</legend>
                <div className="divide-y">
                  {HOLIDAY_CATEGORIES.map((category) => (
                    <CategoryRow
                      key={category}
                      category={category}
                      checked={settings.categories.includes(category)}
                      locked={onlyOne && settings.categories.includes(category)}
                      disabled={!canEdit}
                      describedBy={noteId}
                      onChange={(checked) => toggleCategory(category, checked)}
                    />
                  ))}
                </div>
                <p
                  id={noteId}
                  className="px-4 pb-3.5 text-xs text-pretty text-muted-foreground sm:px-5"
                >
                  Deixe ao menos uma marcada. Para tirar todas, desligue o
                  interruptor acima.
                </p>
              </fieldset>
              <Preview categories={settings.categories} />
            </m.div>
          ) : null}
        </AnimatePresence>
      </div>
    </SettingsGroup>
  )
}
