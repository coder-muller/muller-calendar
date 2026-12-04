import { useRef, useState } from "react"
import { IconChevronRight, IconPlus, IconShieldPlus } from "@tabler/icons-react"
import {
  AnimatePresence,
  LazyMotion,
  domAnimation,
  m,
  useReducedMotion,
} from "motion/react"

import { Button } from "@workspace/ui/components/button"
import { Skeleton } from "@workspace/ui/components/skeleton"
import { cn } from "@workspace/ui/lib/utils"

import {
  RoleEditor,
  type EditorTarget,
} from "@/components/settings/roles/role-editor"
import {
  memberCountLabel,
  summarizePermissions,
} from "@/components/settings/roles/role-summary"
import { EmptyState } from "@/components/spaces/empty-state"
import { PageContainer } from "@/components/spaces/page-container"
import { PageHeader } from "@/components/spaces/page-header"
import { apiErrorMessage } from "@/lib/api"
import { EASE_OUT_STRONG } from "@/lib/motion"
import { useCan, useCurrentSpace, useSpaceRoles } from "@/lib/spaces/queries"
import type { CurrentSpace, SpaceRole } from "@/lib/spaces/types"

/** What the panel is showing: a new role, or one role by its key. */
type Selection = { kind: "create" } | { kind: "edit"; key: string }

/**
 * Full calendar access is only handed out by someone who has it: the owner,
 * anyone who manages calendars, or a role that is not restricted.
 */
function reachesAllCalendars(
  me: CurrentSpace["me"],
  roles: readonly SpaceRole[]
): boolean {
  if (me.isOwner || (me.permissions.calendar?.length ?? 0) > 0) return true
  const mine = roles.find((role) => role.role === me.role)
  return mine ? !mine.calendarAccess.restricted : false
}

export function RolesPage() {
  const current = useCurrentSpace()
  const roles = useSpaceRoles()
  const canCreate = useCan("ac", "create")

  const [selection, setSelection] = useState<Selection | null>(null)
  const [open, setOpen] = useState(false)
  // Each opening starts a fresh form, whatever the last one left behind.
  const [opened, setOpened] = useState(0)
  const headingRef = useRef<HTMLDivElement>(null)

  const me = current.data?.me
  const data = roles.data

  const owner = data?.roles.filter((role) => role.isOwner) ?? []
  // The API also marks the owner as default; it is listed once, above.
  const defaults =
    data?.roles.filter((role) => role.isDefault && !role.isOwner) ?? []
  const custom =
    data?.roles.filter((role) => !role.isOwner && !role.isDefault) ?? []

  function openRole(role: SpaceRole) {
    setSelection({ kind: "edit", key: role.role })
    setOpened((count) => count + 1)
    setOpen(true)
  }

  function openCreate() {
    setSelection({ kind: "create" })
    setOpened((count) => count + 1)
    setOpen(true)
  }

  let target: EditorTarget | null = null
  if (selection?.kind === "create") target = { kind: "create" }
  if (selection?.kind === "edit") {
    const role = data?.roles.find((item) => item.role === selection.key)
    if (role) target = { kind: "edit", role }
  }

  // Keep the last panel mounted while it slides out.
  const editorKey = `${opened}-${
    selection?.kind === "edit" ? selection.key : "create"
  }`

  const failed = roles.isError || current.isError
  const loading = !failed && (roles.isPending || current.isPending)

  return (
    <PageContainer>
      <div ref={headingRef} tabIndex={-1} className="outline-none">
        <PageHeader
          title="Cargos"
          description="O que cada pessoa pode fazer no espaço"
          actions={
            canCreate ? (
              <Button
                size="lg"
                className="h-11 rounded-lg sm:h-9"
                onClick={openCreate}
              >
                <IconPlus aria-hidden data-icon="inline-start" />
                Novo cargo
              </Button>
            ) : null
          }
        />
      </div>

      {failed ? (
        <div
          role="alert"
          className="flex flex-col items-start gap-3 rounded-xl border bg-card p-4 sm:p-6"
        >
          <div className="flex flex-col gap-1">
            <p className="text-sm font-medium">
              Não foi possível carregar os cargos
            </p>
            <p className="text-sm text-muted-foreground">
              {apiErrorMessage(
                roles.error ?? current.error,
                "Verifique sua conexão e tente de novo."
              )}
            </p>
          </div>
          <Button
            variant="outline"
            size="lg"
            className="h-11 rounded-lg sm:h-9"
            onClick={() => {
              void roles.refetch()
              void current.refetch()
            }}
          >
            Tentar de novo
          </Button>
        </div>
      ) : loading || !data || !me ? (
        <RolesSkeleton />
      ) : (
        <LazyMotion features={domAnimation} strict>
          <div className="flex flex-col gap-8">
            <RoleGroup
              title="Padrão"
              roles={[...owner, ...defaults]}
              catalog={data.catalog}
              selectedKey={open ? selectionKey(selection) : null}
              onSelect={openRole}
            />

            <RoleGroup
              title="Personalizados"
              roles={custom}
              catalog={data.catalog}
              selectedKey={open ? selectionKey(selection) : null}
              onSelect={openRole}
              empty={
                <EmptyState
                  icon={IconShieldPlus}
                  title="Nenhum cargo personalizado"
                  description="Crie cargos para dar a cada pessoa só o acesso de que ela precisa."
                  action={
                    canCreate ? (
                      <Button
                        variant="outline"
                        className="h-11 rounded-lg sm:h-8 sm:px-3"
                        onClick={openCreate}
                      >
                        <IconPlus aria-hidden data-icon="inline-start" />
                        Novo cargo
                      </Button>
                    ) : undefined
                  }
                />
              }
            />
          </div>
        </LazyMotion>
      )}

      {target && me && data ? (
        <RoleEditor
          key={editorKey}
          target={target}
          open={open}
          catalog={data.catalog}
          calendars={data.calendars}
          canGrantAllCalendars={reachesAllCalendars(me, data.roles)}
          me={me}
          onClose={() => setOpen(false)}
          onDeleted={() => {
            setOpen(false)
            // The row that opened the panel is gone: land on the page top.
            requestAnimationFrame(() => headingRef.current?.focus())
          }}
        />
      ) : null}
    </PageContainer>
  )
}

function selectionKey(selection: Selection | null) {
  return selection?.kind === "edit" ? selection.key : null
}

function RoleGroup({
  title,
  roles,
  catalog,
  selectedKey,
  onSelect,
  empty,
}: {
  title: string
  roles: SpaceRole[]
  catalog: Parameters<typeof summarizePermissions>[1]
  selectedKey: string | null
  onSelect: (role: SpaceRole) => void
  empty?: React.ReactNode
}) {
  const reduced = useReducedMotion()
  const enter = reduced ? { opacity: 0 } : { opacity: 0, y: 6 }

  return (
    <section className="flex flex-col gap-2">
      <h2 className="px-1 text-xs font-medium text-muted-foreground">
        {title}
      </h2>
      {roles.length === 0 && empty ? (
        empty
      ) : (
        <ul className="flex flex-col overflow-hidden rounded-xl border bg-card">
          {/* The first paint is static; only roles that arrive later enter. */}
          <AnimatePresence initial={false} mode="popLayout">
            {roles.map((role) => (
              <m.li
                key={role.role}
                layout="position"
                initial={enter}
                animate={{
                  opacity: 1,
                  y: 0,
                  transition: { duration: 0.2, ease: EASE_OUT_STRONG },
                }}
                exit={{
                  opacity: 0,
                  transition: { duration: 0.12, ease: EASE_OUT_STRONG },
                }}
                className="border-b bg-card last:border-b-0"
              >
                <RoleRow
                  role={role}
                  catalog={catalog}
                  selected={selectedKey === role.role}
                  onSelect={onSelect}
                />
              </m.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
    </section>
  )
}

function RoleRow({
  role,
  catalog,
  selected,
  onSelect,
}: {
  role: SpaceRole
  catalog: Parameters<typeof summarizePermissions>[1]
  selected: boolean
  onSelect: (role: SpaceRole) => void
}) {
  const summary = summarizePermissions(role, catalog)
  const marker = role.isOwner
    ? null
    : role.isDefault
      ? "Padrão"
      : "Personalizado"

  const content = (
    <>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate text-sm font-medium">{role.label}</span>
          {marker ? (
            <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-[11px] leading-none text-muted-foreground">
              {marker}
            </span>
          ) : (
            <span className="shrink-0 rounded-md bg-foreground px-1.5 py-0.5 text-[11px] leading-none text-background">
              Fixo
            </span>
          )}
        </span>
        <span className="truncate text-xs text-muted-foreground">
          {summary}
        </span>
      </span>
      <span className="flex shrink-0 items-baseline gap-1 text-xs text-muted-foreground">
        <span className="font-mono text-sm text-foreground tabular-nums">
          {role.memberCount}
        </span>
        <span className="hidden sm:inline">
          {memberCountLabel(role.memberCount)}
        </span>
      </span>
    </>
  )

  if (role.isOwner) {
    // The owner holds everything and cannot be edited: not a button.
    return (
      <div className="flex min-h-16 items-center gap-3 px-4 py-3">
        {content}
      </div>
    )
  }

  return (
    <button
      type="button"
      onClick={() => onSelect(role)}
      aria-label={`${role.label}, ${summary}, ${role.memberCount} ${memberCountLabel(role.memberCount)}`}
      className={cn(
        "flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left transition-colors outline-none hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset",
        selected && "bg-muted/60"
      )}
    >
      {content}
      <IconChevronRight
        aria-hidden
        className="size-4 shrink-0 text-muted-foreground"
      />
    </button>
  )
}

const SKELETON_GROUPS = [
  { name: "default", rows: ["a", "b", "c"] },
  { name: "custom", rows: ["a", "b"] },
]

function RolesSkeleton() {
  return (
    <div
      className="flex flex-col gap-8"
      aria-busy="true"
      aria-label="Carregando cargos"
    >
      {SKELETON_GROUPS.map((group) => (
        <div key={group.name} className="flex flex-col gap-2">
          <Skeleton className="ml-1 h-3.5 w-24" />
          <div className="flex flex-col overflow-hidden rounded-xl border bg-card">
            {group.rows.map((row) => (
              <div
                key={row}
                className="flex min-h-16 items-center gap-3 border-b px-4 py-3 last:border-b-0"
              >
                <div className="flex flex-1 flex-col gap-2">
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-3 w-48 max-w-full" />
                </div>
                <Skeleton className="h-4 w-6" />
                <Skeleton className="size-4" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}
