import { useId } from "react"
import type { EventPalette } from "api/spaces-shared"

import { Skeleton } from "@workspace/ui/components/skeleton"
import { Switch } from "@workspace/ui/components/switch"

import { PaletteWeekPreview } from "@/components/calendar/preview/palette-week-preview"
import { SettingsGroup, SettingsRow } from "@/components/settings/settings-rows"
import { useUpdateEventPalette } from "@/lib/spaces/appearance"

/** Same silhouette as the loaded section, so nothing jumps when it arrives. */
export function AppearanceSkeleton() {
  return (
    <output aria-busy="true" className="flex flex-col">
      <span className="sr-only">Carregando</span>
      <Skeleton className="mb-2.5 h-5 w-20" />
      <div className="divide-y overflow-hidden rounded-xl border bg-card">
        <div className="flex min-h-17 items-center gap-3 px-4 py-4 sm:gap-6 sm:px-5">
          <div className="grid flex-1 gap-2">
            <Skeleton className="h-4 w-24 max-w-full" />
            <Skeleton className="h-3.5 w-64 max-w-full" />
          </div>
          <Skeleton className="h-[18px] w-8 rounded-full" />
        </div>
        <div className="h-[calc(208px+1.5rem)] bg-muted/40 sm:h-[calc(208px+2.5rem)]" />
      </div>
    </output>
  )
}

/**
 * How events are coloured for the whole space: pastels by default, or the
 * firmer "vivid" set. One switch that saves at once, over a live mini week
 * that shows the difference. Everyone sees it; whoever may edit the space
 * changes it.
 */
export function AppearanceSection({
  palette,
  canEdit,
}: {
  palette: EventPalette
  canEdit: boolean
}) {
  const update = useUpdateEventPalette()
  const titleId = useId()
  const descriptionId = useId()

  return (
    <SettingsGroup heading="Aparência">
      <SettingsRow
        inline
        label={<span id={titleId}>Cores vivas</span>}
        description={
          <span id={descriptionId}>
            {canEdit
              ? "Cores mais intensas nos eventos, para distinguir os calendários de relance."
              : "Cores mais intensas nos eventos, para distinguir os calendários de relance. Só quem pode editar o espaço muda isso."}
          </span>
        }
      >
        <Switch
          checked={palette === "vivid"}
          disabled={!canEdit}
          aria-labelledby={titleId}
          aria-describedby={descriptionId}
          onCheckedChange={(next) => update.mutate(next ? "vivid" : "soft")}
          className="after:-inset-y-3.5"
        />
      </SettingsRow>
      <div className="bg-muted/40 p-3 sm:p-5">
        <PaletteWeekPreview palette={palette} />
      </div>
    </SettingsGroup>
  )
}
