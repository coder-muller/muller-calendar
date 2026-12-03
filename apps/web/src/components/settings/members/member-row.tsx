import { m } from "motion/react"
import {
  IconArrowsExchange,
  IconDots,
  IconLogout,
  IconUserMinus,
  IconUserCog,
} from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu"

import { MemberAvatar } from "@/components/spaces/member-avatar"
import { RoleBadge } from "@/components/spaces/role-badge"
import { RoleSelect } from "@/components/spaces/role-select"
import type { SpaceMember, SpaceRole } from "@/lib/spaces/types"

import { formatFull } from "./format"
import { LAYOUT_TRANSITION } from "./row-motion"

export type MemberRowActions = {
  /** Viewer may change the role of members who are not the owner. */
  canChangeRoles: boolean
  canRemove: boolean
  viewerIsOwner: boolean
  roles: SpaceRole[] | undefined
  onChangeRole: (member: SpaceMember, role: string) => void
  onRemove: (member: SpaceMember) => void
  onLeave: () => void
  onTransfer: (member: SpaceMember) => void
}

/**
 * One person. Name and e-mail lead; the role is a plain badge, or a
 * borderless select when the viewer may change it (on a desktop). The
 * owner's row has no menu, and nobody can act on their own row but to leave.
 */
export function MemberRow({
  member,
  role,
  roleLabel,
  instant,
  reduce,
  variants,
  actions,
}: {
  member: SpaceMember
  /** The role to show: the pending (optimistic) one while a change saves. */
  role: string
  roleLabel: string
  instant: boolean
  reduce: boolean
  variants: React.ComponentProps<typeof m.li>["variants"]
  actions: MemberRowActions
}) {
  const others = !member.isMe && !member.isOwner
  const canChange = others && actions.canChangeRoles && actions.roles
  const canLeave = member.isMe && !member.isOwner
  const canTransfer = others && actions.viewerIsOwner
  const canRemove = others && actions.canRemove
  const hasMenu = Boolean(canChange) || canLeave || canTransfer || canRemove

  return (
    <m.li
      layout={reduce || instant ? false : "position"}
      transition={LAYOUT_TRANSITION}
      variants={variants}
      initial={false}
      animate="show"
      exit="exit"
      className="flex min-h-16 items-center gap-3 bg-card px-4 py-3 sm:px-5 md:gap-3.5"
    >
      <MemberAvatar name={member.name} image={member.image} />

      <div className="flex min-w-0 flex-1 basis-40 flex-col">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="truncate text-sm font-medium"
            title={`Entrou em ${formatFull(member.createdAt)}`}
          >
            {member.name}
          </span>
          {member.isMe ? (
            <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-[11px] leading-none font-medium text-muted-foreground">
              Você
            </span>
          ) : null}
        </div>
        <span className="truncate text-[13px] text-muted-foreground">
          {member.email}
        </span>
      </div>

      {/* The role is the row's one setting, on the trailing side like every
          other settings row; the join date lives in the name's tooltip. On
          a phone the row stays one line: the role reads as a badge and is
          changed from the menu ("Alterar cargo"). */}
      <div className="flex shrink-0 justify-end md:w-36">
        {canChange ? (
          <>
            <RoleBadge label={roleLabel} className="max-w-24 md:hidden" />
            <RoleSelect
              size="sm"
              roles={actions.roles}
              value={role}
              aria-label={`Cargo de ${member.name}`}
              onValueChange={(next) => {
                if (next !== role) actions.onChangeRole(member, next)
              }}
              className="border-transparent bg-transparent shadow-none hover:bg-muted max-md:hidden dark:bg-transparent"
            />
          </>
        ) : (
          <RoleBadge
            label={roleLabel}
            isOwner={member.isOwner}
            className="max-md:max-w-24"
          />
        )}
      </div>

      {hasMenu ? (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Ações para ${member.name}`}
                data-member-actions={member.id}
                className="max-md:size-11"
              />
            }
          >
            <IconDots aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-52">
            {canChange ? (
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>
                  <IconUserCog aria-hidden />
                  Alterar cargo
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                  <DropdownMenuRadioGroup
                    value={role}
                    onValueChange={(next) => {
                      if (next !== role) actions.onChangeRole(member, next)
                    }}
                  >
                    {actions.roles
                      ?.filter((item) => !item.isOwner)
                      .map((item) => (
                        <DropdownMenuRadioItem
                          key={item.role}
                          value={item.role}
                          disabled={!item.assignable}
                        >
                          {item.label}
                        </DropdownMenuRadioItem>
                      ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            ) : null}
            {canTransfer ? (
              <DropdownMenuItem onClick={() => actions.onTransfer(member)}>
                <IconArrowsExchange aria-hidden />
                Transferir propriedade
              </DropdownMenuItem>
            ) : null}
            {canLeave ? (
              <DropdownMenuItem variant="destructive" onClick={actions.onLeave}>
                <IconLogout aria-hidden />
                Sair do espaço
              </DropdownMenuItem>
            ) : null}
            {canRemove ? (
              <>
                {canChange || canTransfer ? <DropdownMenuSeparator /> : null}
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() => actions.onRemove(member)}
                >
                  <IconUserMinus aria-hidden />
                  Remover do espaço
                </DropdownMenuItem>
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        // Keeps the role badges of every row on one edge.
        <span aria-hidden className="size-11 shrink-0 md:size-8" />
      )}
    </m.li>
  )
}
