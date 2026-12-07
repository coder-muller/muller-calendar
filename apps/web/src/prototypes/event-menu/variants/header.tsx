import {
  ContextMenuContent,
  ContextMenuSeparator,
} from "@workspace/ui/components/context-menu"
import { cn } from "@workspace/ui/lib/utils"

import { RepeatGlyph } from "@/components/calendar/views/repeat-glyph"
import { calendarColorStyle } from "@/lib/calendar/colors"

import { createMenuModel, type MenuModel, type MenuProps } from "../model"
import { Groups, listGroups, POPUP_CLASS } from "../menu-parts"

/** Which event was hit: its calendar dot, title (one line) and when. */
function Header({ model }: { model: MenuModel }) {
  const color = calendarColorStyle(model.event.calendar.color)
  return (
    <div className="px-2 pt-1.5 pb-1">
      <div className="flex items-center gap-2">
        <span
          aria-hidden
          className={cn("size-2 shrink-0 rounded-full", color.dot)}
        />
        <span
          className="min-w-0 flex-1 truncate text-sm font-medium"
          title={model.title}
        >
          {model.title}
        </span>
      </div>
      <div className="mt-0.5 flex items-center gap-1.5 ps-4 text-xs text-muted-foreground">
        <span className="min-w-0 truncate tabular-nums">{model.when}</span>
        {model.recurring && <RepeatGlyph />}
      </div>
    </div>
  )
}

/** 2. Com cabeçalho: the same rows under a quiet header naming the event. */
export function HeaderMenu({ event, data, close }: MenuProps) {
  const model = createMenuModel(event, data, close)
  return (
    <ContextMenuContent
      aria-label={`Ações de ${model.title}`}
      className={cn(POPUP_CLASS, "w-60")}
      onKeyDownCapture={model.onKeyDownCapture}
    >
      <Header model={model} />
      <ContextMenuSeparator />
      <Groups groups={listGroups(model)} />
    </ContextMenuContent>
  )
}
