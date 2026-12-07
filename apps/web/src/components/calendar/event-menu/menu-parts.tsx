import {
  IconCalendarEvent,
  IconCopy,
  IconCopyPlus,
  IconEye,
  IconFolderSymlink,
  IconHistory,
  IconLock,
  IconPencil,
  IconTrash,
  IconVideo,
  type Icon,
} from "@tabler/icons-react"
import { Fragment, type ReactNode } from "react"

import {
  ContextMenuGroup,
  ContextMenuItem,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
} from "@workspace/ui/components/context-menu"
import { cn } from "@workspace/ui/lib/utils"

import { Kbd } from "@/components/calendar/event-peek/key-cap"
import { calendarColorStyle } from "@/lib/calendar/colors"
import type { Calendar, VisibleEvent } from "@/lib/calendar/types"

/** What the menu offers for one event, and what each row does. */
export type MenuModel = {
  event: VisibleEvent
  meeting: { url: string; label: string } | null
  canDuplicate: boolean
  /** Writable calendars for "Mover para"; empty when the event can't move. */
  targets: Calendar[]
  open: () => void
  edit: () => void
  join: () => void
  copyLink: () => void
  duplicate: () => void
  move: (calendarId: string) => void
  history: () => void
  remove: () => void
}

/**
 * One entrance for the whole popup, from the cursor: 140ms in, 100ms out,
 * opacity and a 3% scale (opacity only under reduced motion, `--motion-scale`
 * is 0). No stagger: a context menu is opened all day. The shadcn keyframes
 * are switched off; Base UI's starting/ending styles drive a transition, which
 * can be interrupted halfway. Same family as the event peek card.
 */
export const POPUP_CLASS = cn(
  "overscroll-contain rounded-lg p-1",
  "data-open:animate-none! data-closed:animate-none!",
  "transition-[opacity,scale] duration-[140ms] ease-out-strong",
  "data-starting-style:scale-[calc(1-0.03*var(--motion-scale,1))] data-starting-style:opacity-0",
  "data-ending-style:scale-[calc(1-0.02*var(--motion-scale,1))] data-ending-style:opacity-0 data-ending-style:duration-100"
)

const SUBMENU_CLASS = cn(
  POPUP_CLASS,
  "max-h-[min(20rem,var(--available-height))] w-60 shadow-lg"
)

const ICON =
  "text-muted-foreground group-focus/context-menu-item:text-accent-foreground"

/** A menu row: icon, label, key cap. */
function Row({
  icon: RowIcon,
  label,
  keys,
  shortcut,
  danger,
  onClick,
}: {
  icon: Icon
  label: string
  /** The key cap shown at the end of the row. */
  keys?: string
  /** `aria-keyshortcuts` value. */
  shortcut?: string
  danger?: boolean
  onClick: () => void
}) {
  return (
    <ContextMenuItem
      variant={danger ? "destructive" : "default"}
      aria-keyshortcuts={shortcut}
      onClick={onClick}
    >
      <RowIcon className={danger ? undefined : ICON} />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {keys && <Kbd>{keys}</Kbd>}
    </ContextMenuItem>
  )
}

/** "Mover para ▸": writable calendars with their dot, the current one checked. */
function MoveSub({ model }: { model: MenuModel }) {
  return (
    <ContextMenuSub>
      <ContextMenuSubTrigger delay={60} closeDelay={120} className="gap-2">
        <IconFolderSymlink className="text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate">Mover para</span>
      </ContextMenuSubTrigger>
      <ContextMenuSubContent
        className={SUBMENU_CLASS}
        alignOffset={-5}
        sideOffset={2}
      >
        <ContextMenuRadioGroup
          value={model.event.calendarId}
          onValueChange={(id) => model.move(id)}
        >
          {model.targets.map((calendar) => (
            <ContextMenuRadioItem key={calendar.id} value={calendar.id}>
              <span
                aria-hidden
                className={cn(
                  "size-2 shrink-0 rounded-full",
                  calendarColorStyle(calendar.color).dot
                )}
              />
              <span className="min-w-0 flex-1 truncate" title={calendar.name}>
                {calendar.name}
              </span>
              {calendar.visibility === "private" && (
                <IconLock
                  aria-label="Privado"
                  className="size-3 shrink-0 text-muted-foreground"
                />
              )}
            </ContextMenuRadioItem>
          ))}
        </ContextMenuRadioGroup>
      </ContextMenuSubContent>
    </ContextMenuSub>
  )
}

/** The rows, in their groups. */
function listGroups(model: MenuModel): ReactNode[] {
  const { event, meeting } = model
  const groups: ReactNode[] = []

  groups.push(
    <>
      <Row
        icon={IconCalendarEvent}
        label="Abrir"
        keys="↵"
        shortcut="Enter"
        onClick={model.open}
      />
      <Row
        icon={event.canEdit ? IconPencil : IconEye}
        label={event.canEdit ? "Editar evento" : "Ver detalhes"}
        keys="E"
        shortcut="E"
        onClick={model.edit}
      />
    </>
  )

  if (meeting) {
    groups.push(
      <>
        <Row
          icon={IconVideo}
          label={`Entrar no ${meeting.label}`}
          onClick={model.join}
        />
        <Row
          icon={IconCopy}
          label="Copiar link da reunião"
          onClick={model.copyLink}
        />
      </>
    )
  }

  groups.push(
    <>
      {model.canDuplicate && (
        <Row
          icon={IconCopyPlus}
          label="Duplicar"
          keys="D"
          shortcut="D"
          onClick={model.duplicate}
        />
      )}
      {model.targets.length > 1 && <MoveSub model={model} />}
      <Row
        icon={IconHistory}
        label="Ver histórico"
        keys="H"
        shortcut="H"
        onClick={model.history}
      />
    </>
  )

  if (event.canDelete) {
    groups.push(
      <Row
        icon={IconTrash}
        label="Excluir evento"
        keys="⌫"
        shortcut="Delete"
        danger
        onClick={model.remove}
      />
    )
  }
  return groups
}

/** Groups divided by separators, never a separator at an edge. */
export function MenuGroups({ model }: { model: MenuModel }) {
  return listGroups(model).map((group, index) => (
    // The groups are fixed per menu, in a fixed order: the index is the identity.
    // oxlint-disable-next-line react/no-array-index-key
    <Fragment key={index}>
      {index > 0 && <ContextMenuSeparator />}
      <ContextMenuGroup>{group}</ContextMenuGroup>
    </Fragment>
  ))
}
