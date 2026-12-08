import { flushSync } from "react-dom"
import {
  IconLayoutSidebar,
  IconLayoutSidebarLeftExpand,
  IconPlus,
} from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import { useSidebar } from "@workspace/ui/components/sidebar"
import { cn } from "@workspace/ui/lib/utils"

import {
  SIDEBAR_COLLAPSE_ID,
  SIDEBAR_EXPAND_ID,
} from "@/components/calendar/sidebar/calendar-sidebar"
import {
  NO_WRITABLE_CALENDAR,
  useCanCreateEvent,
} from "@/components/calendar/event-sheet/use-can-create-event"
import { useToday } from "@/components/calendar/use-calendar-nav"
import type { CalendarNav } from "@/components/calendar/use-calendar-nav"
import {
  clampCount,
  formatToolbarRange,
  formatToolbarTitle,
  isRangeView,
  spanLabel,
  type CalendarView,
} from "@/lib/calendar/dates"

import { preloadMonthView } from "@/components/calendar/views/lazy-month"

import { DateTile } from "./date-tile"
import { PeriodNav } from "./period-nav"
import { SegmentedControl, type SegmentOption } from "./segmented-control"
import { ShortcutTooltip } from "./shortcut-tooltip"
import { ToolbarTitle } from "./toolbar-title"
import { useNewEvent } from "./use-new-event"

/**
 * Full names on a phone's second row and on a wide toolbar; three letters
 * when a tablet's toolbar sits beside an open sidebar. The accessible name is
 * always the full one.
 */
function viewOption(
  value: CalendarView,
  full: string,
  short: string,
  shortcut: string
): SegmentOption<CalendarView> {
  return {
    value,
    name: full,
    shortcut,
    label: (
      <>
        <span className="md:@max-3xl:hidden">{full}</span>
        <span className="hidden md:@max-3xl:inline">{short}</span>
      </>
    ),
  }
}

const VIEW_OPTIONS = [
  viewOption("day", "Dia", "Dia", "D"),
  viewOption("week", "Semana", "Sem", "S"),
  {
    ...viewOption("month", "Mês", "Mês", "M"),
    // The month's code is loaded apart: start it before the click lands.
    onIntent: preloadMonthView,
  },
] as const

/** On a phone the week is three days; the shortcut is still S / W. */
const COMPACT_VIEW_OPTIONS = [
  VIEW_OPTIONS[0],
  viewOption("week", "3 dias", "3 dias", "S"),
  VIEW_OPTIONS[2],
] as const

/**
 * The fourth segment, there only while a custom period is on screen: "5 dias"
 * or "3 semanas" (a short "5 d" / "3 sem" on a tablet's narrow toolbar). It
 * is always the chosen one, so it has no shortcut; D / S / M leave it.
 */
function periodOption(
  view: "days" | "weeks",
  count: number | undefined
): SegmentOption<CalendarView> {
  const full = spanLabel(view, count)
  const short = `${clampCount(view, count ?? 0)} ${view === "days" ? "d" : "sem"}`
  return {
    value: view,
    name: full,
    transient: true,
    label: (
      <>
        <span className="md:@max-3xl:hidden">{full}</span>
        <span className="hidden md:@max-3xl:inline">{short}</span>
      </>
    ),
  }
}

/**
 * Phone: opens the drawer. Desktop: shows the sidebar again once it is
 * collapsed (the collapse button lives in the sidebar). Its slot opens with
 * the same curve and duration as the panel so the title never jumps, and the
 * button itself fades in after the slot starts to open.
 */
function SidebarToggle() {
  const { toggleSidebar, open, openMobile, isMobile } = useSidebar()

  if (isMobile) {
    return (
      <ShortcutTooltip label="Barra lateral" shortcut="⌘B">
        <Button
          type="button"
          variant="ghost"
          aria-label="Abrir barra lateral"
          aria-expanded={openMobile}
          onClick={toggleSidebar}
          className="h-11 w-11 shrink-0 rounded-lg px-0 text-muted-foreground hover:text-foreground"
        >
          <IconLayoutSidebar aria-hidden />
        </Button>
      </ShortcutTooltip>
    )
  }

  return (
    <div
      inert={open}
      className={cn(
        "grid transition-[grid-template-columns,margin] ease-(--ease-drawer) motion-reduce:transition-none",
        open
          ? "mr-[-0.75rem] grid-cols-[0fr] duration-[280ms]"
          : "mr-0 grid-cols-[1fr] duration-[220ms]"
      )}
    >
      <div className="min-w-0 overflow-hidden">
        <ShortcutTooltip label="Mostrar barra lateral" shortcut="⌘B">
          <Button
            id={SIDEBAR_EXPAND_ID}
            type="button"
            variant="ghost"
            aria-label="Mostrar barra lateral"
            aria-expanded={open}
            tabIndex={open ? -1 : undefined}
            onClick={() => {
              flushSync(toggleSidebar)
              document
                .getElementById(SIDEBAR_COLLAPSE_ID)
                ?.focus({ preventScroll: true })
            }}
            className={cn(
              "h-11 w-9 shrink-0 rounded-lg px-0 text-muted-foreground transition-[opacity,scale,background-color,color] ease-(--ease-out-strong) hover:text-foreground motion-reduce:transition-none",
              open
                ? "scale-90 opacity-0 duration-100"
                : "scale-100 opacity-100 delay-[60ms] duration-[160ms]"
            )}
          >
            <IconLayoutSidebarLeftExpand aria-hidden />
          </Button>
        </ShortcutTooltip>
      </div>
    </div>
  )
}

/**
 * Off, but still focusable and still answering: `aria-disabled` instead of
 * `disabled`, so the tooltip (and, on a phone, the toast) can say why.
 */
const DISABLED_LOOK =
  "aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-disabled:active:scale-100! aria-disabled:hover:bg-primary"

/**
 * Ink, the page's one emphasis: a labelled button on a wide toolbar, a square
 * icon when the toolbar is narrow.
 */
function NewEventButton({
  onClick,
  enabled,
}: {
  onClick: () => void
  enabled: boolean
}) {
  return (
    <ShortcutTooltip
      label={enabled ? "Novo evento" : NO_WRITABLE_CALENDAR}
      {...(enabled ? { shortcut: "N" } : {})}
    >
      <Button
        type="button"
        onClick={onClick}
        aria-disabled={enabled ? undefined : true}
        className={cn(
          DISABLED_LOOK,
          "h-11 shrink-0 gap-1.5 rounded-lg px-3.5 max-md:hidden md:@max-3xl:w-11 md:@max-3xl:px-0 md:@max-3xl:pointer-fine:w-9"
        )}
      >
        <IconPlus aria-hidden />
        <span className="md:@max-3xl:sr-only">Novo evento</span>
      </Button>
    </ShortcutTooltip>
  )
}

/**
 * Phone only: a round ink "+" in the thumb's corner above the home indicator,
 * out of the grid's way. It lives outside the toolbar's query container (which
 * would otherwise become the containing block of a fixed element).
 */
function NewEventFab({
  onClick,
  enabled,
}: {
  onClick: () => void
  enabled: boolean
}) {
  return (
    <Button
      type="button"
      aria-label="Novo evento"
      aria-disabled={enabled ? undefined : true}
      onClick={onClick}
      className={cn(
        DISABLED_LOOK,
        "fixed right-[max(1rem,env(safe-area-inset-right))] bottom-[calc(1rem+env(safe-area-inset-bottom))] z-30 size-14 rounded-full p-0 shadow-[0_8px_24px_-6px_rgb(0_0_0/0.35),0_2px_6px_rgb(0_0_0/0.15)] md:hidden [&_svg]:size-6"
      )}
    >
      <IconPlus aria-hidden />
    </Button>
  )
}

/**
 * The row under the app header. One row on a desktop; on a phone two:
 * sidebar toggle, title and ‹ Hoje › on the first, the view switch across the
 * second. Which parts show is decided by the toolbar's own width (container
 * queries), since an open sidebar takes 264px from the same screen.
 */
export function Toolbar({ nav }: { nav: CalendarNav }) {
  const { view, anchor, direction, compact, count, setView, goToday, go } = nav
  const today = useToday()
  const newEvent = useNewEvent(view, anchor, compact, count)
  const canCreate = useCanCreateEvent()

  const viewOptions = [
    ...(compact ? COMPACT_VIEW_OPTIONS : VIEW_OPTIONS),
    ...(isRangeView(view) ? [periodOption(view, count)] : []),
  ]

  return (
    <>
      <div className="@container shrink-0 border-b bg-background">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 px-3 py-2 md:flex-nowrap md:gap-3 md:px-4 md:py-3">
          <SidebarToggle />
          <DateTile today={today} onClick={goToday} />
          <div className="min-w-0 flex-1 md:px-1">
            <ToolbarTitle
              title={formatToolbarTitle(view, anchor, { compact, count })}
              range={formatToolbarRange(view, anchor, { compact, count })}
              direction={direction}
            />
          </div>
          <PeriodNav
            view={view}
            compact={compact}
            count={count}
            onPrevious={() => go(-1)}
            onToday={goToday}
            onNext={() => go(1)}
          />
          <SegmentedControl
            value={view}
            options={viewOptions}
            onChange={setView}
            aria-label="Visualização"
            className="h-11 max-md:w-full max-md:basis-full"
            itemClassName="min-w-12"
          />
          <NewEventButton onClick={newEvent} enabled={canCreate} />
        </div>
      </div>
      <NewEventFab onClick={newEvent} enabled={canCreate} />
    </>
  )
}
