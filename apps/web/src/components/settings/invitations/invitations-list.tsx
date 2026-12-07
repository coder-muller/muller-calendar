import { useState } from "react"
import { useNavigate } from "@tanstack/react-router"
import { useQueryClient } from "@tanstack/react-query"
import { IconMailOpened } from "@tabler/icons-react"
import { toast } from "@/lib/toast"

import { Button } from "@workspace/ui/components/button"
import { Skeleton } from "@workspace/ui/components/skeleton"

import { EmptyState } from "@/components/spaces/empty-state"
import { SpaceLogo } from "@/components/spaces/space-logo"
import { apiErrorMessage } from "@/lib/api"
import { queryKeys } from "@/lib/query-keys"
import { useMyInvitations } from "@/lib/spaces/queries"
import { PRESET_LABEL } from "@/lib/spaces/member-access"
import type { MyInvitation } from "@/lib/spaces/types"
import {
  useAcceptInvitation,
  useRejectInvitation,
  useSetActiveSpace,
} from "@/lib/spaces/space-mutations"

const DAY = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short" })

type Outcome = "accepted" | "rejected"

/**
 * My invitations, answered in place. The list is frozen when the page opens,
 * so an answered row stays where it is (turning into "Você entrou" with an
 * "Abrir espaço" button) instead of jumping out from under the pointer.
 */
export function InvitationsList() {
  const query = useMyInvitations()
  const [frozen, setFrozen] = useState<MyInvitation[] | null>(
    () => query.data ?? null
  )
  const [outcomes, setOutcomes] = useState<Record<string, Outcome>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const accept = useAcceptInvitation()
  const reject = useRejectInvitation()
  const open = useSetActiveSpace()
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  // Take the first answer as the list; later refetches do not reshuffle it.
  if (frozen === null && query.data) setFrozen(query.data)

  async function answer(invitation: MyInvitation, outcome: Outcome) {
    setBusy(invitation.id)
    try {
      if (outcome === "accepted") {
        await accept.mutateAsync({ invitationId: invitation.id })
      } else {
        await reject.mutateAsync({ invitationId: invitation.id })
      }
      setOutcomes((current) => ({ ...current, [invitation.id]: outcome }))
      // The invite page behind the e-mailed link now says something else.
      void queryClient.invalidateQueries({
        queryKey: queryKeys.invitation(invitation.id),
      })
    } catch (error) {
      toast.error(
        apiErrorMessage(
          error,
          outcome === "accepted"
            ? "Não foi possível aceitar o convite. Tente novamente."
            : "Não foi possível recusar o convite. Tente novamente."
        )
      )
    } finally {
      setBusy(null)
    }
  }

  async function openSpace(invitation: MyInvitation) {
    setBusy(invitation.id)
    try {
      await open.mutateAsync({ spaceId: invitation.space.id })
      await navigate({ to: "/calendar" })
    } catch (error) {
      toast.error(
        apiErrorMessage(
          error,
          "Não foi possível abrir o espaço. Tente novamente."
        )
      )
      setBusy(null)
    }
  }

  if (query.isError && frozen === null) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p role="alert" className="text-sm text-muted-foreground">
          Não foi possível carregar seus convites.
        </p>
        <Button variant="outline" onClick={() => void query.refetch()}>
          Tentar de novo
        </Button>
      </div>
    )
  }

  if (frozen === null) {
    return (
      <div className="flex flex-col gap-3" aria-busy>
        <Skeleton className="h-16 w-full rounded-lg" />
        <Skeleton className="h-16 w-full rounded-lg" />
      </div>
    )
  }

  if (frozen.length === 0) {
    return (
      <EmptyState
        icon={IconMailOpened}
        title="Nenhum convite por enquanto"
        description="Quando alguém convidar você para um espaço, o convite aparece aqui."
      />
    )
  }

  return (
    // One card of rows, like the rest of the settings, so the invitations
    // stand off the page instead of sitting on it.
    <ul className="divide-y overflow-hidden rounded-xl border bg-card text-card-foreground">
      {frozen.map((invitation) => {
        const outcome = outcomes[invitation.id]
        const isBusy = busy === invitation.id

        return (
          <li
            key={invitation.id}
            className="flex flex-wrap items-center gap-x-3.5 gap-y-3 px-4 py-4 sm:px-5"
          >
            <SpaceLogo
              name={invitation.space.name}
              logo={invitation.space.logo}
              size="lg"
            />
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-sm font-medium">
                {invitation.space.name}
              </span>
              <span className="truncate text-xs text-muted-foreground">
                {outcome === "accepted"
                  ? "Você entrou neste espaço."
                  : outcome === "rejected"
                    ? "Convite recusado."
                    : `${PRESET_LABEL[invitation.preset]} · de ${invitation.inviterName} · expira em ${DAY.format(new Date(invitation.expiresAt))}`}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-2 max-sm:w-full">
              {outcome === "accepted" ? (
                <Button
                  size="sm"
                  className="max-md:h-11 max-sm:flex-1"
                  disabled={isBusy}
                  onClick={() => void openSpace(invitation)}
                >
                  Abrir espaço
                </Button>
              ) : outcome === "rejected" ? null : (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    className="max-md:h-11 max-sm:flex-1"
                    disabled={isBusy}
                    onClick={() => void answer(invitation, "rejected")}
                  >
                    Recusar
                  </Button>
                  <Button
                    size="sm"
                    className="max-md:h-11 max-sm:flex-1"
                    disabled={isBusy}
                    onClick={() => void answer(invitation, "accepted")}
                  >
                    Aceitar
                  </Button>
                </>
              )}
            </div>
          </li>
        )
      })}
    </ul>
  )
}
