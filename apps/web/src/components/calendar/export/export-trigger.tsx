import { IconDownload } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"

import { ShortcutTooltip } from "@/components/calendar/toolbar/shortcut-tooltip"

import { useExportActions } from "./export-panel-context"

/**
 * The toolbar's quiet way in: a ghost icon, as tall as the neighbouring
 * controls. Desktop and tablet only; a phone reaches the panel through the
 * sidebar drawer.
 */
export function ExportTrigger() {
  const { openPanel } = useExportActions()

  return (
    <ShortcutTooltip label="Exportar agenda" shortcut="E">
      <Button
        type="button"
        variant="ghost"
        aria-label="Exportar agenda"
        onClick={openPanel}
        className="h-11 w-11 shrink-0 rounded-lg px-0 text-muted-foreground hover:text-foreground max-md:hidden pointer-fine:md:w-9"
      >
        <IconDownload aria-hidden />
      </Button>
    </ShortcutTooltip>
  )
}
