import { useMemo, useState, type Ref } from "react"
import { AnimatePresence, useReducedMotion } from "motion/react"
import { IconSearch } from "@tabler/icons-react"

import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@workspace/ui/components/input-group"

import { toast } from "@/lib/toast"
import { apiErrorMessage } from "@/lib/api"
import { useChangeMemberRole } from "@/lib/spaces/member-mutations"
import type { SpaceMember, SpaceRole } from "@/lib/spaces/types"

import { firstName, normalize } from "./format"
import { MemberRow, type MemberRowActions } from "./member-row"
import { rowVariants } from "./row-motion"

/** Below this, a search box is more noise than help. */
const SEARCH_FROM = 6

export function MembersSection({
  members,
  hidden,
  roles,
  canChangeRoles,
  canRemove,
  viewerIsOwner,
  listRef,
  onRemove,
  onLeave,
  onTransfer,
}: {
  members: SpaceMember[]
  /** Ids already removed by the viewer: they collapse before the refetch. */
  hidden: ReadonlySet<string>
  roles: SpaceRole[] | undefined
  canChangeRoles: boolean
  canRemove: boolean
  viewerIsOwner: boolean
  listRef: Ref<HTMLUListElement>
  onRemove: (member: SpaceMember) => void
  onLeave: () => void
  onTransfer: (member: SpaceMember) => void
}) {
  const reduce = useReducedMotion() ?? false
  const variants = useMemo(() => rowVariants(reduce), [reduce])
  const change = useChangeMemberRole()
  const [query, setQuery] = useState("")
  // Role shown while a change is saving, so the select answers at once.
  const [pending, setPending] = useState<Record<string, string>>({})

  const visible = members.filter((member) => !hidden.has(member.id))
  const term = normalize(query)
  const searching = term !== ""
  const shown = searching
    ? visible.filter(
        (member) =>
          normalize(member.name).includes(term) ||
          normalize(member.email).includes(term)
      )
    : visible

  function labelOf(role: string, fallback: string) {
    return roles?.find((item) => item.role === role)?.label ?? fallback
  }

  /** Saves a role; the success toast carries the way back. */
  async function applyRole(
    member: SpaceMember,
    role: string,
    previous: { role: string; label: string } | null
  ) {
    setPending((current) => ({ ...current, [member.id]: role }))

    try {
      await change.mutateAsync({ memberId: member.id, role })
    } catch (error) {
      toast.error(
        apiErrorMessage(
          error,
          "Não foi possível alterar o cargo. Tente novamente."
        )
      )
      return
    } finally {
      setPending((current) => {
        const { [member.id]: _done, ...rest } = current
        return rest
      })
    }

    if (previous === null) {
      toast(`Cargo de ${firstName(member.name)} restaurado.`)
      return
    }

    toast(
      `${firstName(member.name)} agora é ${labelOf(role, "outro cargo")}.`,
      {
        description: `Antes: ${previous.label}.`,
        duration: 6000,
        action: {
          label: "Desfazer",
          onClick: () => void applyRole(member, previous.role, null),
        },
      }
    )
  }

  const actions: MemberRowActions = {
    canChangeRoles,
    canRemove,
    viewerIsOwner,
    roles,
    onChangeRole: (member, role) =>
      void applyRole(member, role, {
        role: pending[member.id] ?? member.role,
        label: labelOf(pending[member.id] ?? member.role, member.roleLabel),
      }),
    onRemove,
    onLeave,
    onTransfer,
  }

  return (
    <section aria-labelledby="members-title" className="flex flex-col gap-2.5">
      <div className="flex min-h-9 items-center justify-between gap-4 px-0.5">
        <h2
          id="members-title"
          tabIndex={-1}
          className="text-sm font-medium outline-none"
        >
          Membros{" "}
          <span className="ml-1 font-mono text-xs font-normal text-muted-foreground tabular-nums">
            {visible.length}
          </span>
        </h2>
        {visible.length > SEARCH_FROM ? (
          <InputGroup className="max-w-56 max-md:h-11">
            <InputGroupAddon>
              <IconSearch aria-hidden />
            </InputGroupAddon>
            <InputGroupInput
              type="search"
              value={query}
              placeholder="Buscar"
              aria-label="Buscar membros por nome ou e-mail"
              autoComplete="off"
              className="max-md:text-base"
              onChange={(event) => setQuery(event.target.value)}
            />
          </InputGroup>
        ) : null}
      </div>

      <ul
        ref={listRef}
        tabIndex={-1}
        aria-label="Membros do espaço"
        className="relative divide-y overflow-hidden rounded-xl border bg-card text-card-foreground outline-none"
      >
        <AnimatePresence initial={false} mode="popLayout" custom={searching}>
          {shown.map((member) => {
            const role = pending[member.id] ?? member.role

            return (
              <MemberRow
                key={member.id}
                member={member}
                role={role}
                roleLabel={labelOf(role, member.roleLabel)}
                instant={searching}
                reduce={reduce}
                variants={variants}
                actions={actions}
              />
            )
          })}
        </AnimatePresence>
      </ul>

      {searching && shown.length === 0 ? (
        <output className="block py-6 text-center text-sm text-muted-foreground">
          Ninguém encontrado para “{query.trim()}”.
        </output>
      ) : null}
    </section>
  )
}
