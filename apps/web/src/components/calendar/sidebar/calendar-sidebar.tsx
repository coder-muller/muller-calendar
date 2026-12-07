import { useEffect, useState } from "react"
import { LazyMotion } from "motion/react"
import { flushSync } from "react-dom"
import {
  IconDownload,
  IconLayoutSidebarLeftCollapse,
} from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"

import {
  Sidebar,
  SidebarContent,
  useSidebar,
} from "@workspace/ui/components/sidebar"

import { useExportActions } from "@/components/calendar/export/export-panel-context"
import { preloadExportPanel } from "@/components/calendar/export/lazy-export-panel"
import { MiniMonth } from "@/components/calendar/mini-month"
import { resolveSelection } from "@/components/calendar/mini-month-range"
import type { CalendarNav } from "@/components/calendar/use-calendar-nav"
import { ShortcutTooltip } from "@/components/calendar/toolbar/shortcut-tooltip"
import {
  addDays,
  startOfMonth,
  startOfWeek,
  visibleDays,
  visibleRange,
} from "@/lib/calendar/dates"

import { CalendarList } from "./calendar-list"
import { useMarkedDays } from "./use-marked-days"

/**
 * The sidebar sits under the 56px app header (plus the notch's inset) instead
 * of over it, and is as tall as the space that is left, like settings does.
 */
const HEADER_OFFSET =
  "top-[calc(3.5rem+env(safe-area-inset-top))]! h-[calc(100dvh-3.5rem-env(safe-area-inset-top))]!"

/** Ids the two toggles use to hand focus to each other. */
export const SIDEBAR_COLLAPSE_ID = "calendar-sidebar-collapse"
export const SIDEBAR_EXPAND_ID = "calendar-sidebar-expand"

/**
 * Collapse button at the sidebar's top-right, on the toolbar's first row.
 * Focus moves to the expand button so a keyboard user keeps their place.
 */
function CollapseButton() {
  const { toggleSidebar, open } = useSidebar()

  return (
    <ShortcutTooltip label="Recolher barra lateral" shortcut="⌘B">
      <Button
        id={SIDEBAR_COLLAPSE_ID}
        type="button"
        variant="ghost"
        aria-label="Recolher barra lateral"
        aria-expanded={open}
        onClick={() => {
          flushSync(toggleSidebar)
          document
            .getElementById(SIDEBAR_EXPAND_ID)
            ?.focus({ preventScroll: true })
        }}
        className="size-9 shrink-0 rounded-lg px-0 text-muted-foreground hover:text-foreground"
      >
        <IconLayoutSidebarLeftCollapse aria-hidden />
      </Button>
    </ShortcutTooltip>
  )
}

/** The six-week grid a mini month draws for `month` (end exclusive). */
function gridOf(month: Date): { start: Date; end: Date } {
  const start = startOfWeek(startOfMonth(month))
  return { start, end: addDays(start, 42) }
}

/**
 * Whether the shown month already shows `range` well: every day of it is in
 * the grid, and at least one of them belongs to the month itself (not only
 * to the greyed days around it).
 */
function shows(month: Date, range: { start: Date; end: Date }): boolean {
  const grid = gridOf(month)
  const first = startOfMonth(month)
  const next = new Date(first.getFullYear(), first.getMonth() + 1, 1)
  return (
    range.start >= grid.start &&
    range.end <= grid.end &&
    range.start < next &&
    range.end > first
  )
}

/**
 * The mini month. It shows the month of the period on screen and follows
 * when navigation takes the period out of sight; its own ‹ › only browse,
 * they never move the main view. A period it still shows keeps the month
 * where it is: dragging 2 → 24 Dec gives weeks from 29 Nov, and jumping to
 * November there would pull the grid away from under the pointer. When it
 * does move, it goes to the month of the period's middle day (most of it).
 * Picking a day keeps the current view, a double-click opens just that day
 * (Day view, leaving any custom period), and dragging across days picks a
 * period (one day, a week, N days or N weeks); on a phone either closes the
 * drawer so the result is in sight.
 */
function SidebarMonth({ nav }: { nav: CalendarNav }) {
  const { isMobile, setOpenMobile } = useSidebar()
  // What the main view spans: "N dias" and "N semanas" need their count.
  const span = { compact: nav.compact, count: nav.count }
  const days = visibleDays(nav.view, nav.anchor, span)
  const middle = days[Math.floor(days.length / 2)] ?? nav.anchor
  const range = visibleRange(nav.view, nav.anchor, span)
  const rangeKey = `${range.start.getTime()}:${range.end.getTime()}`

  const [month, setMonth] = useState(() => startOfMonth(middle))
  const [followed, setFollowed] = useState(rangeKey)
  if (followed !== rangeKey) {
    setFollowed(rangeKey)
    if (!shows(month, range)) setMonth(startOfMonth(middle))
  }

  const markedDays = useMarkedDays(month)

  return (
    <MiniMonth
      month={month}
      onMonthChange={setMonth}
      selected={nav.anchor}
      onSelect={(day) => {
        nav.goToDate(day)
        if (isMobile) setOpenMobile(false)
      }}
      onOpenDay={(day) => {
        nav.goToDate(day, "day")
        if (isMobile) setOpenMobile(false)
      }}
      onSelectRange={(from, to) => {
        nav.selectRange(from, to)
        if (isMobile) setOpenMobile(false)
      }}
      resolveRange={(from, to) => resolveSelection(from, to, nav.compact)}
      previewRange={
        nav.view === "month"
          ? undefined
          : (day) => visibleRange(nav.view, day, span)
      }
      highlightRange={
        nav.view === "month"
          ? undefined
          : visibleRange(nav.view, nav.anchor, span)
      }
      markedDays={markedDays}
      headerEnd={isMobile ? undefined : <CollapseButton />}
      className="px-3 pt-3 pb-2"
    />
  )
}

/**
 * How long the sidebar drawer takes to leave (its 450ms slide); the panel's
 * own drawer waits for it so two modal drawers never overlap. The sidebar
 * reports no close-complete signal, and the row unmounts with the drawer, so
 * the wait lives in the export provider.
 */
const DRAWER_EXIT_MS = 450

// Layout and presence animations of the calendar list; its first paint (rows
// already there, `AnimatePresence initial={false}`) needs none of them, so
// they load after it.
const loadLayoutFeatures = () =>
  import("@/lib/motion-features-max").then((module) => module.default)

/**
 * Phone only (the toolbar has no room for the icon there): a quiet row at the
 * bottom of the drawer. The drawer closes first, then the panel opens.
 * Focus comes back to the drawer's toggle, which stays on the page.
 */
function ExportRow() {
  const { setOpenMobile } = useSidebar()
  const { openPanelAfter } = useExportActions()

  return (
    <div className="mx-3 mt-auto border-t py-2">
      <Button
        type="button"
        variant="ghost"
        onPointerEnter={preloadExportPanel}
        onFocus={preloadExportPanel}
        onClick={() => {
          preloadExportPanel()
          setOpenMobile(false)
          openPanelAfter(DRAWER_EXIT_MS)
        }}
        className="h-11 w-full justify-start gap-2.5 rounded-lg px-2 text-muted-foreground hover:text-foreground"
      >
        <IconDownload aria-hidden />
        Exportar agenda
      </Button>
    </div>
  )
}

/**
 * Left of the calendar: the mini month, then the calendars. One column that
 * scrolls as a whole (contained, so a fling at its end never moves the page).
 * Desktop: collapses off the left edge (state kept in the provider's cookie);
 * phone: the same content in the drawer.
 */
export function CalendarSidebar({ nav }: { nav: CalendarNav }) {
  const { open, isMobile, openMobile } = useSidebar()
  const { cancelPendingOpen } = useExportActions()

  // The drawer coming back before the panel's delayed opening: two modal
  // drawers must not overlap, so the panel stays closed.
  useEffect(() => {
    if (openMobile) cancelPendingOpen()
  }, [openMobile, cancelPendingOpen])

  return (
    <Sidebar className={HEADER_OFFSET}>
      {/* Off screen when collapsed: out of the tab order too. */}
      <SidebarContent
        inert={!isMobile && !open}
        className="gap-0 overflow-x-hidden overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)]"
      >
        <SidebarMonth nav={nav} />
        <LazyMotion features={loadLayoutFeatures} strict>
          <CalendarList />
        </LazyMotion>
        {isMobile ? <ExportRow /> : null}
      </SidebarContent>
    </Sidebar>
  )
}
