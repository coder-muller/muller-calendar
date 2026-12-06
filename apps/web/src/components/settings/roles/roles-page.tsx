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
import { useCommandIntent } from "@/components/search/search-provider"
import { EmptyState } from "@/components/spaces/empty-state"
import { PageContainer } from "@/components/spaces/page-container"
import { PageHeader } from "@/components/spaces/page-header"
import { apiErrorMessage } from "@/lib/api"
import { EASE_OUT_STRONG } from "@/lib/motion"
import { useCan, useCurrentSpace, useSpaceRoles } from "@/lib/spaces/queries"
import type { SpaceRole } from "@/lib/spaces/types"

/** What the panel is showing: a new role, or one role by its key. */
type Selection = { kind: "create" } | { kind: "edit"; key: string }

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

  // The API lists the owner first, then the rest by name.
  const list = data?.roles ?? []
  const onlyOwner = list.every((role) => role.isOwner)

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
  useCommandIntent("new-role", openCreate, canCreate)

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
          <div className="flex flex-col gap-4">
            <RoleList
              roles={list}
              catalog={data.catalog}
              canRenameOwner={me.isOwner}
              selectedKey={open ? selectionKey(selection) : null}
              onSelect={openRole}
            />

            {onlyOwner ? (
              <EmptyState
                icon={IconShieldPlus}
                title="Nenhum outro cargo"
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
            ) : null}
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
          canGrantAllCalendars={data.calendarAccessFull}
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

function RoleList({
  roles,
  catalog,
  canRenameOwner,
  selectedKey,
  onSelect,
}: {
  roles: SpaceRole[]
  catalog: Parameters<typeof summarizePermissions>[1]
  canRenameOwner: boolean
  selectedKey: string | null
  onSelect: (role: SpaceRole) => void
}) {
  const reduced = useReducedMotion()
  const enter = reduced ? { opacity: 0 } : { opacity: 0, y: 6 }

  return (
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
              canRenameOwner={canRenameOwner}
              selected={selectedKey === role.role}
              onSelect={onSelect}
            />
          </m.li>
        ))}
      </AnimatePresence>
    </ul>
  )
}

function RoleRow({
  role,
  catalog,
  canRenameOwner,
  selected,
  onSelect,
}: {
  role: SpaceRole
  catalog: Parameters<typeof summarizePermissions>[1]
  canRenameOwner: boolean
  selected: boolean
  onSelect: (role: SpaceRole) => void
}) {
  const summary = summarizePermissions(role, catalog)

  const content = (
    <>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate text-sm font-medium">{role.label}</span>
          {role.isOwner ? (
            <span className="shrink-0 rounded-md bg-foreground px-1.5 py-0.5 text-[11px] leading-none text-background">
              Fixo
            </span>
          ) : null}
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

  if (role.isOwner && !canRenameOwner) {
    // Only the owner can rename this role: for everyone else, not a button.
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

const SKELETON_ROWS = ["a", "b", "c", "d"]

function RolesSkeleton() {
  return (
    <div
      className="flex flex-col overflow-hidden rounded-xl border bg-card"
      aria-busy="true"
      aria-label="Carregando cargos"
    >
      {SKELETON_ROWS.map((row) => (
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
  )
}
