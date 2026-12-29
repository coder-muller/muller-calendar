import { ActionSheetIOS } from "react-native"

import type { SeriesScope } from "./event-api"

const SCOPES: { scope: SeriesScope; label: string }[] = [
  { scope: "this", label: "Só este evento" },
  { scope: "following", label: "Este e os seguintes" },
  { scope: "all", label: "Todos os eventos" },
]

/**
 * The three ways an edit or a delete reaches a series, as the system action
 * sheet. Resolves to null when the person cancels. `onlyWide` leaves "Só
 * este" out (a change of calendar or repetition is never one occurrence).
 */
export function askSeriesScope(options: {
  title: string
  destructive?: boolean
  onlyWide?: boolean
}): Promise<SeriesScope | null> {
  const choices = options.onlyWide ? SCOPES.slice(1) : SCOPES
  return new Promise((resolve) => {
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: options.title,
        options: [...choices.map((c) => c.label), "Cancelar"],
        cancelButtonIndex: choices.length,
        destructiveButtonIndex: options.destructive
          ? choices.map((_, index) => index)
          : undefined,
      },
      (index) => resolve(choices[index]?.scope ?? null)
    )
  })
}
