import { useState } from "react"

import {
  Sidebar,
  SidebarContent,
  useSidebar,
} from "@workspace/ui/components/sidebar"

import { MiniMonth } from "@/components/calendar/mini-month"
import type { CalendarNav } from "@/components/calendar/use-calendar-nav"
import { startOfMonth, visibleRange } from "@/lib/calendar/dates"

import { CalendarList } from "./calendar-list"
import { useMarkedDays } from "./use-marked-days"

/**
 * The sidebar sits under the 56px app header (plus the notch's inset) instead
 * of over it, and is as tall as the space that is left, like settings does.
 */
const HEADER_OFFSET =
  "top-[calc(3.5rem+env(safe-area-inset-top))]! h-[calc(100dvh-3.5rem-env(safe-area-inset-top))]!"

function monthKey(date: Date): number {
  return date.getFullYear() * 12 + date.getMonth()
}

/**
 * The mini month. It shows the month of the day you are on, and follows when
 * navigation takes the main view to another month; its own ‹ › only browse,
 * they never move the main view. Picking a day keeps the current view, and
 * on a phone closes the drawer so the result is in sight.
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

  return (
    <MiniMonth
      month={month}
      onMonthChange={setMonth}
      selected={nav.anchor}
      onSelect={(day) => {
        nav.goToDate(day)
        if (isMobile) setOpenMobile(false)
      }}
      highlightRange={
        nav.view === "month" ? undefined : visibleRange(nav.view, nav.anchor)
      }
      markedDays={markedDays}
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
  return (
    <Sidebar className={HEADER_OFFSET}>
      <SidebarContent className="gap-0 overflow-x-hidden overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)]">
        <SidebarMonth nav={nav} />
        <CalendarList />
      </SidebarContent>
    </Sidebar>
  )
}
