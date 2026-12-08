import { useSidebar } from "@workspace/ui/components/sidebar"

import { useExportActions } from "@/components/calendar/export/export-panel-context"
import { preloadExportPanel } from "@/components/calendar/export/lazy-export-panel"
import { useCommandIntent } from "@/components/search/search-provider"

/**
 * The palette's commands that live on the calendar page: a new event, the
 * export panel and the sidebar. Renders nothing; it only has to sit under
 * the event sheet, export and sidebar providers.
 */
export function CommandIntents({
  newEvent,
  newEventFromTemplate,
}: {
  newEvent: () => void
  newEventFromTemplate: (templateId?: string) => void
}) {
  const { openPanel } = useExportActions()
  const { toggleSidebar, setOpen, setOpenMobile, isMobile } = useSidebar()

  useCommandIntent("new-event", newEvent)
  useCommandIntent("new-event-from-template", (request) =>
    newEventFromTemplate(request.templateId)
  )
  useCommandIntent("export", () => {
    preloadExportPanel()
    openPanel()
  })
  useCommandIntent("toggle-sidebar", toggleSidebar)
  // The calendar list picks "new-calendar" up itself; this only makes room for
  // it (a phone's drawer mounts it on opening, so the request must stay).
  useCommandIntent(
    "new-calendar",
    () => (isMobile ? setOpenMobile(true) : setOpen(true)),
    true,
    false
  )
  return null
}
