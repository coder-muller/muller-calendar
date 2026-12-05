import { useCallback, useMemo } from "react"
import { getRouteApi } from "@tanstack/react-router"
import { IconFilterOff, IconHistory } from "@tabler/icons-react"
import { LazyMotion } from "motion/react"

import { Button } from "@workspace/ui/components/button"

import { AuditFilters } from "@/components/settings/audit/audit-filters"
import { AuditList } from "@/components/settings/audit/audit-list"
import { AuditSkeleton } from "@/components/settings/audit/audit-skeleton"
import {
  minuteToDate,
  useMinute,
} from "@/components/calendar/views/time-grid/use-clock"
import { EmptyState } from "@/components/spaces/empty-state"
import { PageContainer } from "@/components/spaces/page-container"
import { PageHeader } from "@/components/spaces/page-header"
import { apiErrorMessage } from "@/lib/api"
import { useAuditLog } from "@/lib/audit/queries"
import type { AuditSearch } from "@/lib/audit/search"
import { useSessionUser } from "@/lib/auth/use-session-user"
import { useSpaceMembers } from "@/lib/spaces/queries"

const route = getRouteApi("/_authed/_shell/settings/audit")

/** The pill's layout animation is not in `domAnimation`; fetched on demand. */
const loadFeatures = () =>
  import("@/components/settings/audit/motion-features").then(
    (module) => module.default
  )

/**
 * Configurações › Auditoria: everything that was created, changed and deleted
 * in the space, newest first. The filters are the URL's search, so a view can
 * be shared and survives a reload; changing one replaces the history entry
 * instead of adding one per click.
 */
export function AuditPage() {
  const search = route.useSearch()
  const navigate = route.useNavigate()
  const viewerId = useSessionUser()?.id ?? null
  const now = minuteToDate(useMinute())
  const members = useSpaceMembers().data?.members

  const log = useAuditLog(search)
  const { fetchNextPage } = log

  const entries = useMemo(() => {
    // A page refetched while another write landed can repeat a row.
    const seen = new Map(
      (log.data?.pages ?? []).flatMap((page) =>
        page.entries.map((entry) => [entry.id, entry] as const)
      )
    )
    return [...seen.values()]
  }, [log.data])

  const filterKey = JSON.stringify(search)
  const filtered = Object.keys(search).length > 0

  const change = useCallback(
    (patch: AuditSearch) => {
      void navigate({
        search: (previous) => ({ ...previous, ...patch }),
        replace: true,
      })
    },
    [navigate]
  )
  const clear = useCallback(() => {
    void navigate({ search: {}, replace: true })
  }, [navigate])
  const loadMore = useCallback(() => {
    void fetchNextPage()
  }, [fetchNextPage])

  const failed = log.isError && log.data === undefined

  return (
    <LazyMotion features={loadFeatures} strict>
      <PageContainer>
        <PageHeader
          title="Auditoria"
          description="Tudo que foi criado, alterado e excluído no espaço."
        />

        <div className="flex flex-col gap-4">
          <AuditFilters
            search={search}
            members={members ?? []}
            onChange={change}
            onClear={clear}
          />

          {failed ? (
            <div
              role="alert"
              className="flex flex-col items-start gap-3 rounded-xl border bg-card p-4 sm:p-6"
            >
              <div className="flex flex-col gap-1">
                <p className="text-sm font-medium">
                  Não foi possível carregar a auditoria
                </p>
                <p className="text-sm text-muted-foreground">
                  {apiErrorMessage(
                    log.error,
                    "Verifique sua conexão e tente de novo."
                  )}
                </p>
              </div>
              <Button
                variant="outline"
                size="lg"
                className="h-11 rounded-lg sm:h-9"
                onClick={() => void log.refetch()}
              >
                Tentar de novo
              </Button>
            </div>
          ) : log.isPending ? (
            <AuditSkeleton />
          ) : entries.length === 0 ? (
            filtered ? (
              <EmptyState
                icon={IconFilterOff}
                title="Nenhum registro com esses filtros"
                description="Tente outro tipo ou outra pessoa, ou mostre todos os níveis de risco."
                action={
                  <Button
                    variant="outline"
                    className="h-11 rounded-lg sm:h-8 sm:px-3"
                    onClick={clear}
                  >
                    Limpar filtros
                  </Button>
                }
              />
            ) : (
              <EmptyState
                icon={IconHistory}
                title="Nada registrado ainda"
                description="Quando alguém criar, alterar ou excluir algo no espaço, aparece aqui."
              />
            )
          ) : (
            <AuditList
              entries={entries}
              filterKey={filterKey}
              ready={!log.isPlaceholderData}
              dimmed={log.isPlaceholderData}
              viewerId={viewerId}
              now={now}
              hasNextPage={log.hasNextPage}
              fetchingMore={log.isFetchingNextPage}
              loadMoreFailed={log.isFetchNextPageError}
              onLoadMore={loadMore}
            />
          )}
        </div>
      </PageContainer>
    </LazyMotion>
  )
}
