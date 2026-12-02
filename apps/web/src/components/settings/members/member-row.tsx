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

import { formatFull, formatJoined } from "./format"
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
 * One person. Name and e-mail lead; the date is mono and quiet; the role is
 * a plain badge, or a borderless select when the viewer may change it. The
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
      className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b py-3 md:flex-nowrap"
    >
      <MemberAvatar name={member.name} image={member.image} />

      <div className="flex min-w-0 flex-1 basis-40 flex-col">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-sm font-medium">{member.name}</span>
          {member.isMe ? (
            <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-[11px] leading-none font-medium text-muted-foreground">
              Você
            </span>
          ) : null}
        </div>
        <span className="truncate text-xs text-muted-foreground">
          {member.email}
        </span>
      </div>

      <time
        dateTime={member.createdAt}
        title={`Entrou em ${formatFull(member.createdAt)}`}
        className="hidden w-28 shrink-0 text-right font-mono text-xs text-muted-foreground tabular-nums md:block"
      >
        <span className="sr-only">Entrou em </span>
        {formatJoined(member.createdAt)}
      </time>

      <div className="shrink-0 max-md:order-last max-md:w-full max-md:pl-11 md:w-40">
        {canChange ? (
          <RoleSelect
            size="sm"
            roles={actions.roles}
            value={role}
            aria-label={`Cargo de ${member.name}`}
            onValueChange={(next) => {
              if (next !== role) actions.onChangeRole(member, next)
            }}
            className="max-md:w-full md:border-transparent md:bg-transparent md:shadow-none md:hover:bg-muted md:dark:bg-transparent"
          />
        ) : (
          <RoleBadge label={roleLabel} isOwner={member.isOwner} />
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
        <span aria-hidden className="hidden size-8 shrink-0 md:block" />
      )}
    </m.li>
  )
}
