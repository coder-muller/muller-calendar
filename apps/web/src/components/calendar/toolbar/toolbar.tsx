import { IconLayoutSidebar, IconPlus } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import { useSidebar } from "@workspace/ui/components/sidebar"

import { useToday } from "@/components/calendar/use-calendar-nav"
import type { CalendarNav } from "@/components/calendar/use-calendar-nav"
import {
  formatToolbarRange,
  formatToolbarTitle,
  type CalendarView,
} from "@/lib/calendar/dates"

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
  viewOption("month", "Mês", "Mês", "M"),
] as const

function SidebarToggle() {
  const { toggleSidebar, open, openMobile, isMobile } = useSidebar()

  return (
    <ShortcutTooltip label="Barra lateral" shortcut="⌘B">
      <Button
        type="button"
        variant="ghost"
        aria-label="Alternar barra lateral"
        aria-expanded={isMobile ? openMobile : open}
        onClick={toggleSidebar}
        className="h-11 w-11 shrink-0 rounded-lg px-0 text-muted-foreground hover:text-foreground md:w-9"
      >
        <IconLayoutSidebar aria-hidden />
      </Button>
    </ShortcutTooltip>
  )
}

/**
 * Ink, the page's one emphasis: a labelled button on a wide toolbar, a square
 * icon when the toolbar is narrow.
 */
function NewEventButton({ onClick }: { onClick: () => void }) {
  return (
    <ShortcutTooltip label="Novo evento" shortcut="N">
      <Button
        type="button"
        onClick={onClick}
        className="h-11 shrink-0 gap-1.5 rounded-lg px-3.5 max-md:hidden md:@max-3xl:w-11 md:@max-3xl:px-0 md:@max-3xl:pointer-fine:w-9"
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
function NewEventFab({ onClick }: { onClick: () => void }) {
  return (
    <Button
      type="button"
      aria-label="Novo evento"
      onClick={onClick}
      className="fixed right-[max(1rem,env(safe-area-inset-right))] bottom-[calc(1rem+env(safe-area-inset-bottom))] z-30 size-14 rounded-full p-0 shadow-[0_8px_24px_-6px_rgb(0_0_0/0.35),0_2px_6px_rgb(0_0_0/0.15)] md:hidden [&_svg]:size-6"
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
  const { view, anchor, direction, setView, goToday, go } = nav
  const today = useToday()
  const newEvent = useNewEvent(view, anchor)

  return (
    <>
      <div className="@container shrink-0 border-b bg-background">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 px-3 py-2 md:flex-nowrap md:gap-3 md:px-4 md:py-3">
          <SidebarToggle />
          <DateTile today={today} onClick={goToday} />
          <div className="min-w-0 flex-1 md:px-1">
            <ToolbarTitle
              title={formatToolbarTitle(view, anchor)}
              range={formatToolbarRange(view, anchor)}
              direction={direction}
            />
          </div>
          <PeriodNav
            view={view}
            onPrevious={() => go(-1)}
            onToday={goToday}
            onNext={() => go(1)}
          />
          <SegmentedControl
            value={view}
            options={VIEW_OPTIONS}
            onChange={setView}
            aria-label="Visualização"
            className="h-11 max-md:w-full max-md:basis-full"
            itemClassName="min-w-12"
          />
          <NewEventButton onClick={newEvent} />
        </div>
      </div>
      <NewEventFab onClick={newEvent} />
    </>
  )
}
