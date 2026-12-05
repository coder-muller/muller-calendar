import { useEffect, useState } from "react"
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
import { MiniMonth } from "@/components/calendar/mini-month"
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
        nav.view === "month"
          ? undefined
          : visibleRange(nav.view, nav.anchor, {
              compact: nav.compact,
            })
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
        onClick={() => {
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
        <CalendarList />
        {isMobile ? <ExportRow /> : null}
      </SidebarContent>
    </Sidebar>
  )
}
