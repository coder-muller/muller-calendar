import { useEffect, useState } from "react"
import { getRouteApi } from "@tanstack/react-router"

import { Button } from "@workspace/ui/components/button"

import { TransferFlow } from "@/components/settings/space/transfer-dialog"
import { SettingsSection } from "@/components/spaces/settings-section"
import { useSpaceMembers } from "@/lib/spaces/queries"

const route = getRouteApi("/_authed/_shell/settings/space")

export function TransferSection({
  spaceName,
  ownerLabel,
}: {
  spaceName: string
  /** The owner position's label, as the space names it. */
  ownerLabel: string
}) {
  const navigate = route.useNavigate()
  const { transferTo } = route.useSearch()
  const membersQuery = useSpaceMembers()

  const [open, setOpen] = useState(false)
  const [initialMemberId, setInitialMemberId] = useState<string | null>(null)

  const candidates = (membersQuery.data?.members ?? []).filter(
    (member) => !member.isOwner && !member.isMe
  )

  // `?transferTo=<memberId>`: open with that member chosen. The param is
  // dropped once handled, so a reload or going back does not reopen it.
  // Adjusting state while rendering keeps this out of an effect.
  const [handled, setHandled] = useState<string | null>(null)
  if (transferTo && membersQuery.data && handled !== transferTo) {
    setHandled(transferTo)
    if (candidates.some((member) => member.id === transferTo)) {
      setInitialMemberId(transferTo)
      setOpen(true)
    }
  }
  const dropParam = Boolean(transferTo && handled === transferTo)
  useEffect(() => {
    if (dropParam) void navigate({ search: {}, replace: true })
  }, [dropParam, navigate])

  const canTransfer = candidates.length > 0
  const owner = ownerLabel.toLocaleLowerCase("pt-BR")

  return (
    <>
      <SettingsSection
        heading="Propriedade"
        title="Transferir propriedade"
        description={`Passe o espaço para outro membro, que passa a ser ${owner}. Você escolhe se continua nele com acesso total ou se sai.`}
        note={
          membersQuery.isError ? (
            <span id="transfer-hint" role="alert">
              Não foi possível carregar os membros.{" "}
              <button
                type="button"
                className="rounded-sm underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
                onClick={() => void membersQuery.refetch()}
              >
                Tentar de novo
              </button>
            </span>
          ) : !membersQuery.isPending && !canTransfer ? (
            <span id="transfer-hint">
              Convide alguém para o espaço antes de transferir.
            </span>
          ) : null
        }
        footer={
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="h-11 rounded-lg sm:h-8 sm:px-3"
            disabled={!canTransfer}
            aria-describedby={canTransfer ? undefined : "transfer-hint"}
            onClick={() => {
              setInitialMemberId(null)
              setOpen(true)
            }}
          >
            Transferir propriedade
          </Button>
        }
      />

      <TransferFlow
        open={open}
        onOpenChange={setOpen}
        spaceName={spaceName}
        ownerLabel={ownerLabel}
        members={candidates}
        initialMemberId={initialMemberId}
      />
    </>
  )
}
