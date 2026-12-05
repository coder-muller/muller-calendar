import { useState } from "react"
import { flushSync } from "react-dom"
import { IconLayoutSidebarLeftCollapse } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"

import {
  Sidebar,
  SidebarContent,
  useSidebar,
} from "@workspace/ui/components/sidebar"

import { MiniMonth } from "@/components/calendar/mini-month"
import { resolveSelection } from "@/components/calendar/mini-month-range"
import type { CalendarNav } from "@/components/calendar/use-calendar-nav"
import { ShortcutTooltip } from "@/components/calendar/toolbar/shortcut-tooltip"
import { startOfMonth, visibleRange } from "@/lib/calendar/dates"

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

function monthKey(date: Date): number {
  return date.getFullYear() * 12 + date.getMonth()
}

/**
 * The mini month. It shows the month of the day you are on, and follows when
 * navigation takes the main view to another month; its own ‹ › only browse,
 * they never move the main view. Picking a day keeps the current view, and
 * dragging across days picks a period (one day, a week, N days or N weeks);
 * on a phone either closes the drawer so the result is in sight.
 */
function SidebarMonth({ nav }: { nav: CalendarNav }) {
  const { isMobile, setOpenMobile } = useSidebar()
  const [month, setMonth] = useState(() => startOfMonth(nav.anchor))
  const [followed, setFollowed] = useState(() => monthKey(nav.anchor))
  if (followed !== monthKey(nav.anchor)) {
    setFollowed(monthKey(nav.anchor))
    setMonth(startOfMonth(nav.anchor))
  }

  const markedDays = useMarkedDays(month)
  // What the main view spans: "N dias" and "N semanas" need their count.
  const span = { compact: nav.compact, count: nav.count }

  return (
    <MiniMonth
      month={month}
      onMonthChange={setMonth}
      selected={nav.anchor}
      onSelect={(day) => {
        nav.goToDate(day)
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
 * Left of the calendar: the mini month, then the calendars. One column that
 * scrolls as a whole (contained, so a fling at its end never moves the page).
 * Desktop: collapses off the left edge (state kept in the provider's cookie);
 * phone: the same content in the drawer.
 */
export function CalendarSidebar({ nav }: { nav: CalendarNav }) {
  const { open, isMobile } = useSidebar()

  return (
    <Sidebar className={HEADER_OFFSET}>
      {/* Off screen when collapsed: out of the tab order too. */}
      <SidebarContent
        inert={!isMobile && !open}
        className="gap-0 overflow-x-hidden overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)]"
      >
        <SidebarMonth nav={nav} />
        <CalendarList />
      </SidebarContent>
    </Sidebar>
  )
}
