import { useState } from "react"
import { useNavigate } from "@tanstack/react-router"
import { useQueryClient } from "@tanstack/react-query"
import { IconMailOpened } from "@tabler/icons-react"
import { toast } from "@/lib/toast"

import { Button } from "@workspace/ui/components/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog"
import { Skeleton } from "@workspace/ui/components/skeleton"

import { SpaceLogo } from "@/components/spaces/space-logo"
import { apiErrorMessage } from "@/lib/api"
import { queryKeys } from "@/lib/query-keys"
import { useMyInvitations } from "@/lib/spaces/queries"
import type { MyInvitation } from "@/lib/spaces/types"
import {
  useAcceptInvitation,
  useRejectInvitation,
  useSetActiveSpace,
} from "@/lib/spaces/space-mutations"

const DAY = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short" })

type Outcome = "accepted" | "rejected"

/**
 * My invitations, answered in place. The list is frozen when the dialog
 * opens, so an answered row stays where it is (turning into "Você entrou" with
 * an "Abrir espaço" button) instead of jumping out from under the pointer.
 */
export function InvitationsInbox({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-base">Convites</DialogTitle>
          <DialogDescription>
            Convites para entrar em um espaço. Eles expiram em 7 dias.
          </DialogDescription>
        </DialogHeader>
        <InboxBody onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

function InboxBody({ onClose }: { onClose: () => void }) {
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
      await navigate({ to: "/app" })
      onClose()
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
      <div className="flex flex-col items-center gap-2 py-6 text-center">
        <IconMailOpened aria-hidden className="size-6 text-muted-foreground" />
        <p className="text-sm font-medium">Nenhum convite por enquanto</p>
        <p className="max-w-xs text-sm text-pretty text-muted-foreground">
          Quando alguém convidar você para um espaço, o convite aparece aqui.
        </p>
      </div>
    )
  }

  return (
    <ul className="flex max-h-[min(24rem,60svh)] flex-col gap-2 overflow-y-auto">
      {frozen.map((invitation) => {
        const outcome = outcomes[invitation.id]
        const isBusy = busy === invitation.id

        return (
          <li
            key={invitation.id}
            className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border p-3"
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
                    : `${invitation.roleLabel} · de ${invitation.inviterName} · expira em ${DAY.format(new Date(invitation.expiresAt))}`}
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
