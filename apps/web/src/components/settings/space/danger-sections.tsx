import { useState } from "react"

import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@workspace/ui/components/alert-dialog"
import { Button } from "@workspace/ui/components/button"
import { Spinner } from "@workspace/ui/components/spinner"

import { ConfirmWithCodeDialog } from "@/components/spaces/confirm-with-code-dialog"
import { SettingsSection } from "@/components/spaces/settings-section"
import { apiErrorMessage } from "@/lib/api"
import { useDeleteSpace, useLeaveSpace } from "@/lib/spaces/space-mutations"
import { toast } from "@/lib/toast"

/** Owner only: deletes the space for everyone, after name and e-mailed code. */
export function DangerZone({ spaceName }: { spaceName: string }) {
  const [open, setOpen] = useState(false)
  const deleteSpace = useDeleteSpace()

  return (
    <>
      <SettingsSection
        tone="danger"
        heading="Zona de perigo"
        title="Excluir espaço"
        description="Remove o espaço com os membros, os calendários e os convites. Não dá para desfazer."
        footer={
          <Button
            type="button"
            variant="destructive"
            size="lg"
            className="h-11 rounded-lg sm:h-8 sm:px-3"
            onClick={() => setOpen(true)}
          >
            Excluir espaço
          </Button>
        }
      />
      <ConfirmWithCodeDialog
        open={open}
        onOpenChange={setOpen}
        action="delete-space"
        title={`Excluir o espaço ${spaceName}?`}
        description="Todos os membros perdem o acesso, e os calendários, os eventos e os convites do espaço são removidos para sempre."
        confirmLabel="Excluir espaço"
        confirmName={{
          expected: spaceName,
          label: `Digite "${spaceName}" para confirmar`,
        }}
        onConfirm={async ({ proof, confirmName }) => {
          await deleteSpace.mutateAsync({
            confirmName: confirmName ?? spaceName,
            ...proof,
          })
          toast.success("Espaço excluído.")
        }}
      />
    </>
  )
}

/** Everyone but the owner: leave the space, after a plain confirmation. */
export function LeaveSection({ spaceName }: { spaceName: string }) {
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const leave = useLeaveSpace()

  async function confirm() {
    setError(null)
    try {
      await leave.mutateAsync()
      setOpen(false)
      toast.success(`Você saiu de ${spaceName}.`)
    } catch (failure) {
      setError(
        apiErrorMessage(failure, "Não foi possível sair. Tente novamente.")
      )
    }
  }

  return (
    <>
      <SettingsSection
        heading="Zona de perigo"
        title="Sair do espaço"
        description="Você perde o acesso a este espaço. Para voltar, alguém precisa convidar você de novo."
        footer={
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="h-11 rounded-lg text-destructive hover:text-destructive sm:h-8 sm:px-3"
            onClick={() => {
              setError(null)
              setOpen(true)
            }}
          >
            Sair do espaço
          </Button>
        }
      />
      <AlertDialog
        open={open}
        onOpenChange={(next) => {
          if (!leave.isPending) setOpen(next)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Sair de {spaceName}?</AlertDialogTitle>
            <AlertDialogDescription>
              Você perde o acesso ao espaço agora. Para voltar, será preciso um
              novo convite.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <AlertDialogFooter>
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="h-11 rounded-lg sm:h-8 sm:px-3"
              disabled={leave.isPending}
              onClick={() => setOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="lg"
              className="h-11 rounded-lg sm:h-8 sm:px-3"
              disabled={leave.isPending}
              aria-busy={leave.isPending || undefined}
              onClick={() => void confirm()}
            >
              {leave.isPending ? (
                <Spinner role="presentation" aria-hidden />
              ) : null}
              Sair do espaço
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
