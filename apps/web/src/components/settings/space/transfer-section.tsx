import { useEffect, useState } from "react"
import { getRouteApi } from "@tanstack/react-router"

import { Button } from "@workspace/ui/components/button"

import {
  TransferDialog,
  type TransferChoice,
} from "@/components/settings/space/transfer-dialog"
import { ConfirmWithCodeDialog } from "@/components/spaces/confirm-with-code-dialog"
import { MemberAvatar } from "@/components/spaces/member-avatar"
import { SettingsSection } from "@/components/spaces/settings-section"
import { toast } from "@/lib/toast"
import { useSpaceMembers, useSpaceRoles } from "@/lib/spaces/queries"
import { useTransferOwnership } from "@/lib/spaces/space-mutations"

const route = getRouteApi("/_authed/_shell/settings/space")

export function TransferSection({ spaceName }: { spaceName: string }) {
  const navigate = route.useNavigate()
  const { transferTo } = route.useSearch()
  const membersQuery = useSpaceMembers()
  const rolesQuery = useSpaceRoles()
  const transfer = useTransferOwnership()

  const [dialogOpen, setDialogOpen] = useState(false)
  const [initialMemberId, setInitialMemberId] = useState<string | null>(null)
  const [choice, setChoice] = useState<TransferChoice | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)

  const after = choice?.after
  const leaves = after?.type === "leave"
  // Undefined while the roles load or failed: never guess a label.
  const keptRole =
    after?.type === "keep"
      ? rolesQuery.data?.roles.find((item) => item.role === after.role)?.label
      : undefined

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
      setDialogOpen(true)
    }
  }
  const dropParam = Boolean(transferTo && handled === transferTo)
  useEffect(() => {
    if (dropParam) void navigate({ search: {}, replace: true })
  }, [dropParam, navigate])

  function openDialog() {
    setInitialMemberId(null)
    setDialogOpen(true)
  }

  const canTransfer = candidates.length > 0

  return (
    <>
      <SettingsSection
        title="Transferir propriedade"
        description="Passe o espaço para outro membro. Só quem tem a propriedade pode excluir o espaço, e você não pode sair dele sem antes transferi-la."
        footer={
          <>
            {membersQuery.isError ? (
              <span
                id="transfer-hint"
                role="alert"
                className="text-sm text-muted-foreground"
              >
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
              <span
                id="transfer-hint"
                className="text-sm text-muted-foreground"
              >
                Convide alguém para o espaço antes de transferir.
              </span>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="h-11 rounded-lg sm:h-10"
              disabled={!canTransfer}
              aria-describedby={canTransfer ? undefined : "transfer-hint"}
              onClick={openDialog}
            >
              Transferir propriedade
            </Button>
          </>
        }
      />

      <TransferDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        spaceName={spaceName}
        members={candidates}
        roles={rolesQuery.data?.roles}
        initialMemberId={initialMemberId}
        onContinue={(next) => {
          setChoice(next)
          setDialogOpen(false)
          setConfirmOpen(true)
        }}
      />

      {choice ? (
        <ConfirmWithCodeDialog
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          action="transfer-ownership"
          title={`Transferir ${spaceName} para ${choice.member.name}?`}
          description={
            leaves
              ? "Você sai do espaço assim que a transferência for concluída e perde o acesso a ele. Só quem assumir a propriedade pode desfazer isso."
              : keptRole
                ? `Você continua no espaço como ${keptRole}, mas deixa de ter a propriedade. Só quem assumir a propriedade pode desfazer isso.`
                : "Você continua no espaço, mas deixa de ter a propriedade. Só quem assumir a propriedade pode desfazer isso."
          }
          confirmLabel="Transferir propriedade"
          onConfirm={async ({ code }) => {
            const result = await transfer.mutateAsync({
              memberId: choice.member.id,
              after: choice.after,
              code,
            })
            toast.success(
              result.left
                ? `A propriedade do espaço foi transferida para ${choice.member.name}. Você saiu do espaço.`
                : `A propriedade do espaço foi transferida para ${choice.member.name}.`
            )
          }}
        >
          <div className="flex items-center gap-3 rounded-lg border bg-muted/40 px-3 py-2.5">
            <MemberAvatar
              name={choice.member.name}
              image={choice.member.image}
            />
            <span className="grid min-w-0">
              <span className="truncate text-sm font-medium">
                {choice.member.name}
              </span>
              <span className="truncate text-xs text-muted-foreground">
                {choice.member.email}
              </span>
            </span>
          </div>
        </ConfirmWithCodeDialog>
      ) : null}
    </>
  )
}
