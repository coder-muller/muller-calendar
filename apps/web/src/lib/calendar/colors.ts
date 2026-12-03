import type { CalendarColor } from "api/calendar-shared"

/**
 * Classes for one calendar colour. The app is neutral; colour shows up only
 * in event data, as quiet pastels from the `--event-*` tokens. Tailwind only
 * sees whole class names, so every class below is written out literally.
 *
 * - `dot`: small solid marker beside a calendar name
 * - `swatch`: solid fill for the colour picker
 * - `soft`: tinted event surface, low alpha so ink text reads in both themes
 * - `accent`: border colour for the 3px left rule of an event block
 * - `ring`: selected / focus ring
 * - `check`: checked state of a calendar's checkbox
 */
export type CalendarColorStyle = {
  label: string
  dot: string
  swatch: string
  soft: string
  accent: string
  ring: string
  check: string
}

export const CALENDAR_COLOR_STYLES: Record<CalendarColor, CalendarColorStyle> =
  {
    blue: {
      label: "Azul",
      dot: "bg-event-blue",
      swatch: "bg-event-blue",
      soft: "bg-event-blue/20 dark:bg-event-blue/18",
      accent: "border-event-blue",
      ring: "ring-event-blue",
      check:
        "data-checked:border-event-blue data-checked:bg-event-blue data-checked:text-[oklch(0.205_0_0)] dark:data-checked:bg-event-blue",
    },
    teal: {
      label: "Turquesa",
      dot: "bg-event-teal",
      swatch: "bg-event-teal",
      soft: "bg-event-teal/20 dark:bg-event-teal/18",
      accent: "border-event-teal",
      ring: "ring-event-teal",
      check:
        "data-checked:border-event-teal data-checked:bg-event-teal data-checked:text-[oklch(0.205_0_0)] dark:data-checked:bg-event-teal",
    },
    green: {
      label: "Verde",
      dot: "bg-event-green",
      swatch: "bg-event-green",
      soft: "bg-event-green/20 dark:bg-event-green/18",
      accent: "border-event-green",
      ring: "ring-event-green",
      check:
        "data-checked:border-event-green data-checked:bg-event-green data-checked:text-[oklch(0.205_0_0)] dark:data-checked:bg-event-green",
    },
    amber: {
      label: "Âmbar",
      dot: "bg-event-amber",
      swatch: "bg-event-amber",
      soft: "bg-event-amber/20 dark:bg-event-amber/18",
      accent: "border-event-amber",
      ring: "ring-event-amber",
      check:
        "data-checked:border-event-amber data-checked:bg-event-amber data-checked:text-[oklch(0.205_0_0)] dark:data-checked:bg-event-amber",
    },
    orange: {
      label: "Laranja",
      dot: "bg-event-orange",
      swatch: "bg-event-orange",
      soft: "bg-event-orange/20 dark:bg-event-orange/18",
      accent: "border-event-orange",
      ring: "ring-event-orange",
      check:
        "data-checked:border-event-orange data-checked:bg-event-orange data-checked:text-[oklch(0.205_0_0)] dark:data-checked:bg-event-orange",
    },
    rose: {
      label: "Rosa",
      dot: "bg-event-rose",
      swatch: "bg-event-rose",
      soft: "bg-event-rose/20 dark:bg-event-rose/18",
      accent: "border-event-rose",
      ring: "ring-event-rose",
      check:
        "data-checked:border-event-rose data-checked:bg-event-rose data-checked:text-[oklch(0.205_0_0)] dark:data-checked:bg-event-rose",
    },
    lilac: {
      label: "Lilás",
      dot: "bg-event-lilac",
      swatch: "bg-event-lilac",
      soft: "bg-event-lilac/20 dark:bg-event-lilac/18",
      accent: "border-event-lilac",
      ring: "ring-event-lilac",
      check:
        "data-checked:border-event-lilac data-checked:bg-event-lilac data-checked:text-[oklch(0.205_0_0)] dark:data-checked:bg-event-lilac",
    },
    stone: {
      label: "Areia",
      dot: "bg-event-stone",
      swatch: "bg-event-stone",
      soft: "bg-event-stone/20 dark:bg-event-stone/18",
      accent: "border-event-stone",
      ring: "ring-event-stone",
      check:
        "data-checked:border-event-stone data-checked:bg-event-stone data-checked:text-[oklch(0.205_0_0)] dark:data-checked:bg-event-stone",
    },
  }

export function calendarColorStyle(color: CalendarColor): CalendarColorStyle {
  return CALENDAR_COLOR_STYLES[color]
}
