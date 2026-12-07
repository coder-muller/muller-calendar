import { IconDownload } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import { useIsMobile } from "@workspace/ui/hooks/use-mobile"

import { ShortcutTooltip } from "@/components/calendar/toolbar/shortcut-tooltip"
import { HeaderSlot } from "@/components/shell/header-slot"

import { useExportActions } from "./export-panel-context"
import { preloadExportPanel } from "./lazy-export-panel"

/**
 * The quiet way into the export panel: a secondary icon button in the app
 * header, beside the search pill it is styled after. It is rendered by the
 * calendar page and portaled up, so it only exists there. Desktop and tablet
 * only; a phone reaches the panel through the sidebar drawer.
 */
export function ExportTrigger() {
  const { openPanel } = useExportActions()
  // Not rendered at all on a phone, so the header slot stays empty (no gap).
  const phone = useIsMobile()
  if (phone) return null

  return (
    <HeaderSlot>
      <ShortcutTooltip label="Exportar agenda" shortcut="E">
        <Button
          type="button"
          variant="secondary"
          size="icon-sm"
          aria-label="Exportar agenda"
          onPointerEnter={preloadExportPanel}
          onFocus={preloadExportPanel}
          onClick={() => {
            preloadExportPanel()
            openPanel()
          }}
          className="size-8 rounded-lg bg-muted/70 text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <IconDownload aria-hidden className="size-4" stroke={1.75} />
        </Button>
      </ShortcutTooltip>
    </HeaderSlot>
  )
}
