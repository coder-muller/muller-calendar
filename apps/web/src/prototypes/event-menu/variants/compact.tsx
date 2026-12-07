import { ContextMenuContent } from "@workspace/ui/components/context-menu"
import { cn } from "@workspace/ui/lib/utils"

import { createMenuModel, type MenuProps } from "../model"
import { Groups, listGroups, POPUP_CLASS } from "../menu-parts"

/** 1. Compacto: a plain list, icon + label + key cap, grouped by separators. */
export function CompactMenu({ event, data, close }: MenuProps) {
  const model = createMenuModel(event, data, close)
  return (
    <ContextMenuContent
      aria-label={`Ações de ${model.title}`}
      className={cn(POPUP_CLASS, "w-56")}
      onKeyDownCapture={model.onKeyDownCapture}
    >
      <Groups groups={listGroups(model)} />
    </ContextMenuContent>
  )
}
