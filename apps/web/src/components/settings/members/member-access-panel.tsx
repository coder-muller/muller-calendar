import { useId, useState, type ReactNode } from "react"
import {
  IconArrowsExchange,
  IconLogout,
  IconUserMinus,
  IconX,
} from "@tabler/icons-react"
import { managesCalendars, type MemberAccess } from "api/spaces-shared"

import { Button } from "@workspace/ui/components/button"
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from "@workspace/ui/components/drawer"
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@workspace/ui/components/sheet"
import { Switch } from "@workspace/ui/components/switch"
import { useIsMobile } from "@workspace/ui/hooks/use-mobile"
import { cn } from "@workspace/ui/lib/utils"

import { SWIPE_IGNORE } from "@/components/calendar/event-sheet/swipe-ignore"
import { MemberAvatar } from "@/components/spaces/member-avatar"
import {
  CALENDARS_LOCKED,
  LEVEL_LABEL,
  PERMISSION_GROUPS,
  PRESET_HINT,
  PRESET_LABEL,
  REASON_OUTRANKED,
  applyPreset,
  changeBlocker,
  customDetail,
  holds,
  levelOf,
  outranks,
  presetKeyOf,
  reachedCount,
  reachesAll,
  withAllCalendars,
  withCalendarLevel,
  withPermission,
  type AccessLevel,
  type CalendarRef,
  type Preset,
  type Viewer,
} from "@/lib/spaces/member-access"
import type { SpaceMember } from "@/lib/spaces/types"

import {
  CalendarDot,
  LockedHint,
  OwnerBadge,
  SavedIndicator,
  YouBadge,
} from "./member-parts"
import { Segmented, type SegmentOption } from "./segmented"

const SINCE_FORMAT = new Intl.DateTimeFormat("pt-BR", {
  month: "long",
  year: "numeric",
})

// ---------------------------------------------------------------- the shell

/** Same family as the export sheet: floating card, 440px wide. */
const DESKTOP_SHEET = cn(
  "[--sheet-inset:max(0.75rem,env(safe-area-inset-right))]",
  "data-[side=right]:inset-y-3 data-[side=right]:right-(--sheet-inset) data-[side=right]:h-auto data-[side=right]:w-[calc(100%-0.75rem-var(--sheet-inset))] data-[side=right]:border-0 data-[side=right]:sm:max-w-110",
  "gap-0 overflow-hidden rounded-2xl bg-card p-0 text-card-foreground",
  "shadow-[0_24px_64px_-16px_oklch(0_0_0/0.3),0_0_0_1px_oklch(0_0_0/0.06)] dark:shadow-[0_24px_64px_-16px_oklch(0_0_0/0.6),0_0_0_1px_oklch(1_0_0/0.08)]",
  "duration-300 ease-(--ease-drawer) data-ending-style:duration-200",
  "data-ending-style:opacity-[var(--motion-scale,1)] data-starting-style:opacity-[var(--motion-scale,1)]",
  "data-[side=right]:data-ending-style:translate-x-[calc((100%+var(--sheet-inset)+0.75rem)*var(--motion-scale,1))] data-[side=right]:data-starting-style:translate-x-[calc((100%+var(--sheet-inset)+0.75rem)*var(--motion-scale,1))]"
)

const LIGHT_VEIL =
  "supports-backdrop-filter:backdrop-blur-none duration-300 ease-(--ease-drawer) data-ending-style:duration-200"

const PHONE_DRAWER = cn(
  "[--drawer-content-height:92dvh] data-[swipe-axis=y]:[--drawer-content-max-height:92dvh]",
  "bg-card data-[swipe-direction=down]:rounded-t-2xl"
)

const ROUND_BUTTON =
  "absolute top-4 right-4 z-10 size-9 rounded-full text-muted-foreground hover:text-foreground pointer-coarse:size-11"

/**
 * A right sheet on a desktop, a near-full-height drawer on a phone. Which one
 * is decided when the panel opens and kept until it closes, so a rotation
 * cannot swap the container under the person's finger.
 */
export function MemberAccessShell({
  open,
  onOpenChange,
  onClosed,
  finalFocus,
  initialFocus,
  title,
  description,
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onClosed: () => void
  finalFocus: () => HTMLElement | null
  initialFocus: () => HTMLElement | boolean
  title: string
  description: string
  children: ReactNode
}) {
  const live = useIsMobile()
  const [snapshot, setSnapshot] = useState({ open, mobile: live })
  if (snapshot.open !== open) {
    setSnapshot({ open, mobile: open ? live : snapshot.mobile })
  }

  if (snapshot.mobile) {
    return (
      <Drawer
        open={open}
        onOpenChange={onOpenChange}
        onOpenChangeComplete={(next) => {
          if (!next) onClosed()
        }}
        showSwipeHandle
      >
        <DrawerContent
          className={PHONE_DRAWER}
          initialFocus={initialFocus}
          finalFocus={finalFocus}
        >
          <DrawerClose
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Fechar"
                className={ROUND_BUTTON}
              />
            }
          >
            <IconX aria-hidden />
          </DrawerClose>
          <DrawerTitle className="sr-only">{title}</DrawerTitle>
          <DrawerDescription className="sr-only">
            {description}
          </DrawerDescription>
          {children}
        </DrawerContent>
      </Drawer>
    )
  }

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      onOpenChangeComplete={(next) => {
        if (!next) onClosed()
      }}
    >
      <SheetContent
        showCloseButton={false}
        overlayClassName={LIGHT_VEIL}
        className={DESKTOP_SHEET}
        initialFocus={initialFocus}
        finalFocus={finalFocus}
      >
        <SheetClose
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Fechar"
              className={ROUND_BUTTON}
            />
          }
        >
          <IconX aria-hidden />
        </SheetClose>
        <SheetTitle className="sr-only">{title}</SheetTitle>
        <SheetDescription className="sr-only">{description}</SheetDescription>
        {children}
      </SheetContent>
    </Sheet>
  )
}

// ---------------------------------------------------------------- the body

function SectionLabel({
  children,
  aside,
}: {
  children: ReactNode
  aside?: ReactNode
}) {
  return (
    <div className="flex items-baseline justify-between px-1 pb-1.5">
      <span className="text-xs font-medium text-muted-foreground">
        {children}
      </span>
      {aside}
    </div>
  )
}

function PermissionRow({
  label,
  description,
  checked,
  disabled,
  reason,
  onChange,
}: {
  label: string
  description: string
  checked: boolean
  disabled: boolean
  reason?: string | null | undefined
  onChange: (next: boolean) => void
}) {
  const id = useId()
  return (
    <li className="bg-card">
      <LockedHint
        reason={reason}
        className="flex w-full [&>span:last-child]:px-3 [&>span:last-child]:pb-2.5"
      >
        <label
          htmlFor={id}
          className={cn(
            "flex min-h-11 w-full items-start gap-3 px-3 py-2.5",
            disabled
              ? "cursor-not-allowed"
              : "cursor-pointer active:bg-muted/70 [@media(hover:hover)]:hover:bg-muted/50"
          )}
        >
          <span
            className={cn(
              "flex min-w-0 flex-1 flex-col gap-0.5",
              disabled && "opacity-60"
            )}
          >
            <span className="text-sm font-medium text-pretty">{label}</span>
            <span className="text-xs text-pretty text-muted-foreground">
              {description}
            </span>
          </span>
          <Switch
            id={id}
            checked={checked}
            disabled={disabled}
            onCheckedChange={onChange}
            className="mt-0.5"
          />
        </label>
      </LockedHint>
    </li>
  )
}

function CalendarRow({
  calendar,
  level,
  readOnly,
  blocked,
  onChange,
}: {
  calendar: CalendarRef
  level: AccessLevel
  readOnly: boolean
  /** Whether a level is out of the viewer's reach, with the reason. */
  blocked: (level: AccessLevel) => string | null
  onChange: (level: AccessLevel) => void
}) {
  const levels: AccessLevel[] =
    calendar.kind === "holidays"
      ? ["read", "hidden"]
      : ["write", "read", "hidden"]
  const options = levels.map((value) => {
    const reason = blocked(value)
    const option: SegmentOption<AccessLevel> = {
      value,
      label: LEVEL_LABEL[value],
      disabled: reason !== null && value !== level,
    }
    if (reason) option.title = reason
    return option
  })
  const touchReason = readOnly
    ? null
    : (options.find((option) => option.disabled)?.title ?? null)

  return (
    <li className="flex flex-col gap-2 bg-card px-3 py-2.5">
      <span
        title={calendar.name}
        className={cn(
          "flex min-w-0 items-center gap-2.5 transition-opacity duration-150 ease-(--ease-out-strong) motion-reduce:transition-none",
          level === "hidden" && "opacity-55"
        )}
      >
        <CalendarDot color={calendar.color} />
        <span className="min-w-0 truncate text-sm font-medium">
          {calendar.name}
        </span>
      </span>
      <Segmented
        value={level}
        options={options}
        onChange={onChange}
        readOnly={readOnly}
        label={`Acesso a ${calendar.name}`}
        tone="quiet"
        className="h-11 w-full sm:h-9 sm:pointer-coarse:h-11"
      />
      {touchReason ? (
        // Touch has no hover title: the reason a level is out of reach shows.
        <span className="text-xs text-pretty text-muted-foreground pointer-fine:hidden">
          {touchReason}
        </span>
      ) : null}
    </li>
  )
}

export type MemberAccessPanelProps = {
  member: SpaceMember
  /** The member's access as the viewer reads it (never null here). */
  access: MemberAccess
  calendars: CalendarRef[]
  ownerLabel: string
  viewer: Viewer
  /** Viewer may change other people's access (`member.update`). */
  canUpdate: boolean
  /** Viewer may remove members (`member.delete`). */
  canDelete: boolean
  savedVersion: number
  onChange: (access: MemberAccess) => void
  onTransfer: (member: SpaceMember) => void
  onRemove: (member: SpaceMember) => void
  onLeave: () => void
}

export function MemberAccessPanel({
  member,
  access,
  calendars,
  ownerLabel,
  viewer,
  canUpdate,
  canDelete,
  savedVersion,
  onChange,
  onTransfer,
  onRemove,
  onLeave,
}: MemberAccessPanelProps) {
  const isSelf = member.isMe
  const editable = canUpdate && !isSelf && !member.isOwner
  const readOnly = !editable
  const listId = useId()
  const allId = useId()
  const allTitleId = `${allId}-title`
  const allHintId = `${allId}-hint`

  const preset: Preset = presetKeyOf(access)
  const manages = managesCalendars(access.permissions)
  const allCalendars = reachesAll(access)
  const reached = reachedCount(access, calendars)

  const blockedFull =
    changeBlocker(viewer, calendars, access, applyPreset("full")) !== null
  const blockedBasic =
    changeBlocker(viewer, calendars, access, applyPreset("basic")) !== null

  const canTransfer = viewer.isOwner && !member.isOwner && !isSelf
  const canRemove = canDelete && !member.isOwner && !isSelf
  const removeBlocked = canRemove && !outranks(viewer, access)
  const canLeave = isSelf && !member.isOwner

  const allBlocker = changeBlocker(
    viewer,
    calendars,
    access,
    withAllCalendars(access, calendars, !allCalendars)
  )
  const allSwitchDisabled = readOnly || manages || allBlocker !== null

  const note = member.isOwner
    ? "Tem todas as permissões, sempre."
    : isSelf
      ? "Só quem gerencia membros pode mudar seu acesso."
      : readOnly
        ? "Você não pode mudar o acesso de outras pessoas."
        : null

  const hasFooter = canTransfer || canRemove || canLeave

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex shrink-0 flex-col gap-4 py-6 pr-16 pl-5 sm:pl-6">
        <div className="flex items-center gap-4">
          <MemberAvatar
            name={member.name}
            image={member.image}
            className="size-14 text-lg"
          />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <h2
              title={member.name}
              className="line-clamp-2 text-lg leading-tight font-semibold tracking-tight break-words"
            >
              {member.name}
            </h2>
            <span className="text-sm [overflow-wrap:anywhere] text-muted-foreground">
              {member.email}
            </span>
          </div>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5 text-[13px] text-muted-foreground">
          {member.isOwner ? <OwnerBadge label={ownerLabel} /> : null}
          {isSelf ? <YouBadge /> : null}
          <span>
            No espaço desde {SINCE_FORMAT.format(new Date(member.createdAt))}
          </span>
          {editable ? (
            <SavedIndicator version={savedVersion} className="ml-auto" />
          ) : null}
        </div>
      </header>

      <div
        {...SWIPE_IGNORE}
        className="flex min-h-0 flex-1 [scrollbar-width:thin] flex-col gap-6 overflow-y-auto overscroll-contain border-t px-5 pt-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-6"
      >
        {note ? (
          <p className="rounded-xl bg-muted/60 px-3.5 py-3 text-sm text-pretty text-muted-foreground">
            {note}
          </p>
        ) : null}

        {member.isOwner ? null : (
          <>
            <section
              aria-label="Nível de acesso"
              className="flex flex-col gap-2"
            >
              <Segmented<Preset>
                value={preset}
                readOnly={readOnly}
                label="Nível de acesso"
                className="h-11 sm:h-10 sm:pointer-coarse:h-11"
                options={[
                  {
                    value: "basic",
                    label: PRESET_LABEL.basic,
                    disabled: blockedBasic && preset !== "basic",
                    ...(blockedBasic
                      ? { title: "Tem acesso que você não pode remover." }
                      : {}),
                  },
                  {
                    value: "full",
                    label: PRESET_LABEL.full,
                    disabled: blockedFull && preset !== "full",
                    ...(blockedFull
                      ? { title: "Você não tem todo o acesso." }
                      : {}),
                  },
                  {
                    value: "custom",
                    label: PRESET_LABEL.custom,
                    passive: true,
                  },
                ]}
                onChange={(next) => {
                  if (next === "custom") return
                  onChange(applyPreset(next))
                }}
              />
              <p
                aria-live="polite"
                className="min-h-10 px-1 text-[13px] text-pretty text-muted-foreground"
              >
                {preset === "custom"
                  ? customDetail(access, calendars)
                  : PRESET_HINT[preset]}
                {editable && (blockedFull || blockedBasic) ? (
                  <span className="mt-1 block">
                    Alguns níveis ficam indisponíveis porque você não tem todo o
                    acesso.
                  </span>
                ) : null}
              </p>
            </section>

            {PERMISSION_GROUPS.map((group) => (
              <section
                key={group.id}
                aria-label={group.label}
                className="flex flex-col"
              >
                <SectionLabel>{group.label}</SectionLabel>
                <ul className="divide-y overflow-hidden rounded-xl border">
                  {group.items.map((item) => {
                    const on = holds(access.permissions, item.key)
                    const blocker = changeBlocker(
                      viewer,
                      calendars,
                      access,
                      withPermission(access, item.key, !on)
                    )
                    return (
                      <PermissionRow
                        key={item.key}
                        label={item.label}
                        description={item.description}
                        checked={on}
                        disabled={readOnly || blocker !== null}
                        reason={readOnly ? null : blocker}
                        onChange={(next) =>
                          onChange(withPermission(access, item.key, next))
                        }
                      />
                    )
                  })}
                </ul>
              </section>
            ))}

            <fieldset className="m-0 flex min-w-0 flex-col border-0 p-0">
              <legend className="sr-only">Calendários</legend>
              <SectionLabel
                aside={
                  calendars.length > 0 ? (
                    <span className="font-mono text-xs text-muted-foreground tabular-nums">
                      {reached}/{calendars.length}
                    </span>
                  ) : null
                }
              >
                Calendários
              </SectionLabel>
              <div className="overflow-hidden rounded-xl border">
                <label
                  htmlFor={allId}
                  className={cn(
                    "flex min-h-11 items-start gap-3 bg-card px-3 py-2.5",
                    allSwitchDisabled
                      ? "cursor-not-allowed"
                      : "cursor-pointer active:bg-muted/70 [@media(hover:hover)]:hover:bg-muted/50"
                  )}
                >
                  <span
                    className={cn(
                      "flex min-w-0 flex-1 flex-col gap-0.5",
                      allSwitchDisabled && "opacity-60"
                    )}
                  >
                    <span id={allTitleId} className="text-sm font-medium">
                      Todos os calendários
                    </span>
                    <span
                      id={allHintId}
                      className="text-xs text-pretty text-muted-foreground"
                    >
                      {manages
                        ? CALENDARS_LOCKED
                        : !readOnly && allBlocker
                          ? allBlocker
                          : "Inclui os que forem criados depois."}
                    </span>
                  </span>
                  <Switch
                    id={allId}
                    checked={allCalendars}
                    disabled={allSwitchDisabled}
                    aria-labelledby={allTitleId}
                    aria-describedby={allHintId}
                    aria-controls={listId}
                    onCheckedChange={(next) =>
                      onChange(withAllCalendars(access, calendars, next))
                    }
                    className="mt-0.5"
                  />
                </label>

                <div
                  id={listId}
                  inert={allCalendars}
                  className={cn(
                    "grid transition-[grid-template-rows,opacity] ease-(--ease-out-strong) motion-reduce:transition-[opacity] motion-reduce:duration-150",
                    allCalendars
                      ? "grid-rows-[0fr] opacity-0 duration-[180ms]"
                      : "grid-rows-[1fr] opacity-100 duration-[220ms]"
                  )}
                >
                  <div className="min-h-0 overflow-hidden">
                    <ul className="divide-y border-t">
                      {calendars.map((calendar) => (
                        <CalendarRow
                          key={calendar.id}
                          calendar={calendar}
                          level={levelOf(access, calendar)}
                          readOnly={readOnly}
                          blocked={(level) =>
                            changeBlocker(
                              viewer,
                              calendars,
                              access,
                              withCalendarLevel(access, calendar.id, level)
                            )
                          }
                          onChange={(next) =>
                            onChange(
                              withCalendarLevel(access, calendar.id, next)
                            )
                          }
                        />
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            </fieldset>
          </>
        )}

        {hasFooter ? (
          <div className="mt-2 flex flex-col gap-1 border-t pt-4">
            {canTransfer ? (
              <Button
                type="button"
                variant="ghost"
                onClick={() => onTransfer(member)}
                className="h-auto min-h-11 w-full justify-start py-2 text-left whitespace-normal"
              >
                <IconArrowsExchange aria-hidden />
                Tornar {ownerLabel.toLocaleLowerCase("pt-BR")} do espaço
              </Button>
            ) : null}
            {canRemove ? (
              <LockedHint
                reason={removeBlocked ? REASON_OUTRANKED : null}
                className="w-full [&>button]:w-full"
              >
                <Button
                  type="button"
                  variant="ghost"
                  disabled={removeBlocked}
                  onClick={() => onRemove(member)}
                  className="h-auto min-h-11 w-full justify-start py-2 text-left whitespace-normal text-destructive hover:bg-destructive/10 hover:text-destructive"
                >
                  <IconUserMinus aria-hidden />
                  Remover do espaço
                </Button>
              </LockedHint>
            ) : null}
            {canLeave ? (
              <Button
                type="button"
                variant="ghost"
                onClick={onLeave}
                className="h-auto min-h-11 w-full justify-start py-2 text-left whitespace-normal text-destructive hover:bg-destructive/10 hover:text-destructive"
              >
                <IconLogout aria-hidden />
                Sair do espaço
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  )
}
