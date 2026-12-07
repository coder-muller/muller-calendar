import {
  IconCalendarEvent,
  IconCopyPlus,
  IconEye,
  IconHistory,
  IconLink,
  IconPencil,
  IconTrash,
  IconVideo,
  type Icon,
} from "@tabler/icons-react"

import {
  ContextMenuContent,
  ContextMenuGroup,
  ContextMenuItem,
  ContextMenuSeparator,
} from "@workspace/ui/components/context-menu"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@workspace/ui/components/tooltip"
import { cn } from "@workspace/ui/lib/utils"

import { Kbd } from "@/components/calendar/event-peek/key-cap"

import { createMenuModel, type MenuProps } from "../model"
import { MoveSub, POPUP_CLASS, Row } from "../menu-parts"

/** Same family as the popup: opacity and a hair of scale, instant when chained. */
const TOOLTIP_CLASS = cn(
  "data-[state=delayed-open]:animate-none! data-open:animate-none! data-closed:animate-none!",
  "transition-[opacity,scale] duration-[125ms] ease-out-strong",
  "data-starting-style:scale-[calc(1-0.03*var(--motion-scale,1))] data-starting-style:opacity-0",
  "data-ending-style:opacity-0 data-instant:duration-0"
)

type StripButton = {
  id: string
  icon: Icon
  label: string
  keys?: string
  shortcut?: string
  danger?: boolean
  run: () => void
}

function StripItem({ button }: { button: StripButton }) {
  const ButtonIcon = button.icon
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <ContextMenuItem
            variant={button.danger ? "destructive" : "default"}
            aria-label={button.label}
            aria-keyshortcuts={button.shortcut}
            onClick={button.run}
            className="h-9 justify-center gap-0 px-0 py-0"
          />
        }
      >
        <ButtonIcon
          className={cn(
            "size-4.5",
            !button.danger &&
              "text-muted-foreground group-focus/context-menu-item:text-accent-foreground"
          )}
        />
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={6} className={TOOLTIP_CLASS}>
        {button.label}
        {button.keys && (
          <Kbd className="border-background/20 bg-background/10 text-background/80">
            {button.keys}
          </Kbd>
        )}
      </TooltipContent>
    </Tooltip>
  )
}

/**
 * 3. Faixa rápida: the four things done most as square icon buttons on top
 * (each one a menu item, with a tooltip and an accessible name), then a short
 * list. Absent actions leave the strip, the others keep their column.
 */
export function StripMenu({ event, data, close }: MenuProps) {
  const model = createMenuModel(event, data, close)

  const strip: StripButton[] = [
    model.canEdit
      ? {
          id: "edit",
          icon: IconPencil,
          label: "Editar evento",
          keys: "E",
          shortcut: "E",
          run: model.edit,
        }
      : {
          id: "details",
          icon: IconEye,
          label: "Ver detalhes",
          keys: "E",
          shortcut: "E",
          run: model.edit,
        },
  ]
  if (model.canDuplicate) {
    strip.push({
      id: "duplicate",
      icon: IconCopyPlus,
      label: "Duplicar",
      keys: "D",
      shortcut: "D",
      run: model.duplicate,
    })
  }
  if (model.meeting) {
    strip.push({
      id: "copy",
      icon: IconLink,
      label: "Copiar link da reunião",
      run: model.copyLink,
    })
  }
  if (model.canDelete) {
    strip.push({
      id: "delete",
      icon: IconTrash,
      label: "Excluir evento",
      keys: "⌫",
      shortcut: "Delete",
      danger: true,
      run: model.remove,
    })
  }

  return (
    <ContextMenuContent
      aria-label={`Ações de ${model.title}`}
      className={cn(POPUP_CLASS, "w-56")}
      onKeyDownCapture={model.onKeyDownCapture}
    >
      <ContextMenuGroup className="grid grid-cols-4 gap-1">
        {strip.map((button) => (
          <StripItem key={button.id} button={button} />
        ))}
      </ContextMenuGroup>
      <ContextMenuSeparator />
      <ContextMenuGroup>
        <Row
          icon={IconCalendarEvent}
          label="Abrir"
          keys="↵"
          shortcut="Enter"
          onClick={model.open}
        />
        {model.meeting && (
          <Row
            icon={IconVideo}
            label={`Entrar no ${model.meeting.label}`}
            onClick={model.join}
          />
        )}
        <MoveSub model={model} />
        <Row
          icon={IconHistory}
          label="Ver histórico"
          keys="H"
          shortcut="H"
          onClick={model.history}
        />
      </ContextMenuGroup>
    </ContextMenuContent>
  )
}
