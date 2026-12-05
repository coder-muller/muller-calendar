import { useId, type ReactNode } from "react"
import { DEFAULT_HOLIDAY_CATEGORIES } from "api/holidays"

import { Button } from "@workspace/ui/components/button"
import { Switch } from "@workspace/ui/components/switch"

import { PaletteWeekPreview } from "@/components/calendar/preview/palette-week-preview"
import { OnboardingPane } from "@/components/onboarding/onboarding-stage"
import {
  useHolidaySettings,
  useUpdateHolidaySettings,
} from "@/lib/calendar/holidays"
import { useUpdateEventPalette } from "@/lib/spaces/appearance"
import { useCurrentSpace } from "@/lib/spaces/queries"

/**
 * One row of the card: the whole row is the label, the switch sits at the
 * trailing edge. Always at least 4rem tall, so the touch target is never
 * short; the pressed tint answers touch, the hover tint only fine pointers
 * (Tailwind's `hover:` is already gated to `(hover: hover)`).
 */
function SwitchRow({
  title,
  description,
  checked,
  disabled,
  onChange,
}: {
  title: ReactNode
  description: ReactNode
  checked: boolean
  disabled: boolean
  onChange: (next: boolean) => void
}) {
  const switchId = useId()
  const titleId = useId()
  const descriptionId = useId()

  return (
    <label
      htmlFor={switchId}
      className={
        disabled
          ? "flex min-h-16 cursor-default items-center gap-4 px-4 py-3.5 select-none"
          : "flex min-h-16 cursor-pointer touch-manipulation items-center gap-4 px-4 py-3.5 transition-colors duration-150 select-none hover:bg-muted/40 active:bg-muted/60"
      }
    >
      <span className="min-w-0 flex-1">
        <span id={titleId} className="block text-sm font-medium">
          {title}
        </span>
        <span
          id={descriptionId}
          className="mt-0.5 block text-[13px] text-pretty text-muted-foreground"
        >
          {description}
        </span>
      </span>
      <Switch
        id={switchId}
        checked={checked}
        disabled={disabled}
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        onCheckedChange={onChange}
      />
    </label>
  )
}

/**
 * "Deixe o calendário do seu jeito": two choices over a live demo week. The
 * switches show the defaults (soft colours, holidays on) from the first frame
 * and are only disabled until what is saved arrives, so nothing resizes or
 * flips when the queries resolve. Both save at once through the same
 * optimistic mutations as the settings, so "Continuar" never waits for them.
 */
export function CalendarStep({ onContinue }: { onContinue: () => void }) {
  const current = useCurrentSpace()
  const holidays = useHolidaySettings()
  const updatePalette = useUpdateEventPalette()
  const updateHolidays = useUpdateHolidaySettings()

  // Anyone in the space can reach this URL; only who may edit it saves.
  const canEdit =
    current.data !== undefined &&
    (current.data.me.isOwner ||
      (current.data.me.permissions.organization?.includes("update") ?? false))
  const palette = current.data?.space.eventPalette ?? "soft"
  const holidaysOn = holidays.data?.enabled ?? true
  const holidayData = holidays.data

  return (
    <OnboardingPane
      title="Deixe o calendário do seu jeito"
      description="Escolha como os eventos aparecem. Você pode mudar isso depois nas configurações do espaço."
    >
      <div className="flex flex-col gap-6">
        <PaletteWeekPreview palette={palette} holidays={holidaysOn} entrance />

        <div className="divide-y overflow-hidden rounded-xl border bg-card text-card-foreground">
          <SwitchRow
            title="Cores vivas"
            description="Cores mais intensas para distinguir os calendários."
            checked={palette === "vivid"}
            disabled={!canEdit}
            onChange={(next) => updatePalette.mutate(next ? "vivid" : "soft")}
          />
          <SwitchRow
            title="Feriados no Brasil"
            description="Feriados nacionais e pontos facultativos. Ajuste quais entram depois, nas configurações."
            checked={holidaysOn}
            disabled={!canEdit || holidayData === undefined}
            onChange={(next) =>
              updateHolidays.mutate({
                enabled: next,
                // Never send an empty list when switching on.
                categories:
                  holidayData && holidayData.categories.length > 0
                    ? holidayData.categories
                    : [...DEFAULT_HOLIDAY_CATEGORIES],
              })
            }
          />
        </div>

        <Button
          type="button"
          size="lg"
          className="h-11 w-full rounded-lg"
          onClick={onContinue}
        >
          Continuar
        </Button>
      </div>
    </OnboardingPane>
  )
}
