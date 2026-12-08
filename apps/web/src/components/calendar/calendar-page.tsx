import { Suspense, useCallback, useEffect, useState } from "react"
import type { CSSProperties } from "react"
import { LazyMotion } from "motion/react"

import { SidebarProvider } from "@workspace/ui/components/sidebar"
import { TooltipProvider } from "@workspace/ui/components/tooltip"
import { cn } from "@workspace/ui/lib/utils"

import {
  ExportPanelProvider,
  useExportActions,
} from "@/components/calendar/export/export-panel-context"
import { ExportTrigger } from "@/components/calendar/export/export-trigger"
import {
  LazyExportPanel,
  preloadExportPanel,
} from "@/components/calendar/export/lazy-export-panel"
import { CommandIntents } from "@/components/calendar/command-intents"
import { SearchReveal } from "@/components/search/search-reveal"
import { CalendarSidebar } from "@/components/calendar/sidebar/calendar-sidebar"
import { Toolbar } from "@/components/calendar/toolbar/toolbar"
import {
  useNewEvent,
  useOpenNewEvent,
} from "@/components/calendar/toolbar/use-new-event"
import { EventSheetProvider } from "@/components/calendar/event-sheet/event-sheet-provider"
import { ScopeDialogProvider } from "@/components/calendar/event-sheet/scope-dialog"
import { CalendarViews } from "@/components/calendar/views/calendar-views"
import { useCalendarNav } from "@/components/calendar/use-calendar-nav"
import { useCalendarShortcuts } from "@/components/calendar/use-calendar-shortcuts"
import { whenIdle } from "@/lib/idle"
import { usePrefetchTemplates } from "@/lib/templates/queries"

/** The 264px aside, a little wider than settings' for the mini month. */
const SIDEBAR_STYLE: CSSProperties & Record<"--sidebar-width", string> = {
  "--sidebar-width": "16.5rem",
}

/**
 * Exactly what is left under the sticky 56px app header (and the notch):
 * the page never scrolls, the grid scrolls inside. `dvh` follows a phone's
 * URL bar, so the toolbar and the grid always end at the real bottom edge.
 */
const PAGE_HEIGHT = "h-[calc(100dvh-3.5rem-env(safe-area-inset-top))]"

/** The provider's own cookie (`sidebar_state`), which it writes but never reads. */
function readSidebarOpen(): boolean {
  const saved = /(?:^|;\s*)sidebar_state=(true|false)/.exec(document.cookie)
  // Nothing saved yet: open where there is room beside the grid.
  return saved ? saved[1] === "true" : window.innerWidth >= 1024
}

// The animation features arrive after first paint instead of blocking it:
// nothing on screen at first depends on them (every presence starts with
// `initial={false}`), so the page paints in its final state and the motion
// is ready for the first interaction.
const loadAnimationFeatures = () =>
  import("@/lib/motion-features").then((module) => module.default)

/** Everything that needs the sheet's context lives under its provider. */
function CalendarLayout() {
  const nav = useCalendarNav()
  const newEvent = useNewEvent(nav.view, nav.anchor, nav.compact, nav.count)
  const newEventFromTemplate = useOpenNewEvent(
    nav.view,
    nav.anchor,
    nav.compact,
    nav.count
  )
  usePrefetchTemplates()
  const { openPanel: openExportPanel } = useExportActions()
  // The panel's code loads once the first screen is ready and the browser is
  // idle; the shortcut, the button (hover, focus, click) and the palette's
  // command call `preloadExportPanel` too, which also lets the panel show
  // itself before that.
  useEffect(() => whenIdle(preloadExportPanel, 1000), [])
  const openPanel = useCallback(() => {
    preloadExportPanel()
    openExportPanel()
  }, [openExportPanel])
  useCalendarShortcuts(nav, newEvent, openPanel)
  const { goToDate } = nav
  const openDay = useCallback((day: Date) => goToDate(day, "day"), [goToDate])

  return (
    <>
      <CalendarSidebar nav={nav} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Toolbar nav={nav} />
        <CalendarViews
          view={nav.view}
          count={nav.count}
          anchor={nav.anchor}
          direction={nav.direction}
          onNavigate={nav.go}
          onOpenDay={openDay}
        />
      </div>
      {/* Portals into the app header, so it lives only on this page. */}
      <ExportTrigger />
      <Suspense fallback={null}>
        <LazyExportPanel nav={nav} />
      </Suspense>
      <SearchReveal />
      <CommandIntents
        newEvent={newEvent}
        newEventFromTemplate={newEventFromTemplate}
      />
    </>
  )
}

/**
 * The space's home: a toolbar, a collapsible sidebar (mini month and
 * calendars) and the day, week or month grid, with the event sheet over
 * them. Where you are (view and day) is in the URL; the sidebar's open state
 * is remembered in a cookie on a desktop, and on a phone it is a drawer.
 */
export function CalendarPage() {
  // Read once: afterwards the provider owns the state.
  const [defaultOpen] = useState(readSidebarOpen)

  return (
    <LazyMotion features={loadAnimationFeatures} strict>
      <TooltipProvider delay={500}>
        <ScopeDialogProvider>
          <EventSheetProvider>
            <ExportPanelProvider>
              <SidebarProvider
                defaultOpen={defaultOpen}
                style={SIDEBAR_STYLE}
                className={cn("min-h-0 overflow-hidden", PAGE_HEIGHT)}
              >
                <CalendarLayout />
              </SidebarProvider>
            </ExportPanelProvider>
          </EventSheetProvider>
        </ScopeDialogProvider>
      </TooltipProvider>
    </LazyMotion>
  )
}
