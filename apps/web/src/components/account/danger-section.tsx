import { useState } from "react"

import { Badge } from "@workspace/ui/components/badge"
import { Button } from "@workspace/ui/components/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select"
import { Spinner } from "@workspace/ui/components/spinner"

import { SettingsSection } from "@/components/spaces/settings-section"
import { ConfirmWithCodeDialog } from "@/components/spaces/confirm-with-code-dialog"
import { SpaceLogo } from "@/components/spaces/space-logo"
import { useDeleteAccount } from "@/lib/account/mutations"
import { useOwnedSpaces } from "@/lib/account/queries"
import { useSessionUser } from "@/lib/auth/use-session-user"
import type { AccountDeletionStep, OwnedSpace } from "@/lib/spaces/types"

const DELETE = "delete"
const TRANSFER = "transfer:"

/** The plan is `spaceId -> "delete" | "transfer:<memberId>"`. */
type Choices = Record<string, string | undefined>

function choiceFor(space: OwnedSpace, choices: Choices) {
  // Nobody to hand it to: deleting is the only way out.
  if (space.candidates.length === 0) return DELETE
  return choices[space.id]
}

function toPlan(spaces: OwnedSpace[], choices: Choices): AccountDeletionStep[] {
  return spaces.flatMap((space): AccountDeletionStep[] => {
    const choice = choiceFor(space, choices)
    if (choice === DELETE) return [{ spaceId: space.id, action: "delete" }]
    if (choice?.startsWith(TRANSFER)) {
      return [
        {
          spaceId: space.id,
          action: "transfer",
          memberId: choice.slice(TRANSFER.length),
        },
      ]
    }
    return []
  })
}

type Stage = "closed" | "plan" | "confirm"

export function DangerSection() {
  const user = useSessionUser()
  const owned = useOwnedSpaces()
  const deleteAccount = useDeleteAccount()
  const [stage, setStage] = useState<Stage>("closed")
  const [choices, setChoices] = useState<Choices>({})

  const spaces = owned.data ?? []
  const plan = toPlan(spaces, choices)

  function start() {
    setStage(spaces.length > 0 ? "plan" : "confirm")
  }

  const blocked = owned.isPending || owned.isError

  return (
    <SettingsSection
      tone="danger"
      title="Zona de perigo"
      description="Excluir a conta apaga seu perfil, suas sessões e seu acesso a todos os espaços. Não dá para desfazer."
      footer={
        <>
          {owned.isError ? (
            <span className="mr-auto text-xs text-muted-foreground">
              Não foi possível verificar seus espaços.{" "}
              <button
                type="button"
                className="underline underline-offset-3 hover:text-foreground"
                onClick={() => void owned.refetch()}
              >
                Tentar de novo
              </button>
            </span>
          ) : null}
          <Button
            type="button"
            variant="destructive"
            size="lg"
            className="h-11 rounded-lg sm:h-9"
            disabled={blocked}
            onClick={start}
          >
            {owned.isPending ? (
              <Spinner role="presentation" aria-hidden />
            ) : null}
            Excluir conta
          </Button>
        </>
      }
    >
      <PlanDialog
        open={stage === "plan"}
        onOpenChange={(open) => setStage(open ? "plan" : "closed")}
        spaces={spaces}
        choices={choices}
        setChoice={(spaceId, value) =>
          setChoices((current) => ({ ...current, [spaceId]: value }))
        }
        complete={plan.length === spaces.length}
        onContinue={() => setStage("confirm")}
      />

      {stage === "confirm" ? (
        <ConfirmWithCodeDialog
          open
          onOpenChange={(open) => {
            if (!open) setStage("closed")
          }}
          action="delete-account"
          title="Excluir sua conta?"
          description="Sua conta e seus dados serão apagados para sempre. Digite seu e-mail para receber o código de confirmação."
          confirmLabel="Excluir conta"
          confirmName={
            user
              ? {
                  expected: user.email,
                  label: "Digite seu e-mail para confirmar",
                }
              : undefined
          }
          onConfirm={({ code }) => deleteAccount.mutateAsync({ plan, code })}
        />
      ) : null}
    </SettingsSection>
  )
}

function PlanDialog({
  open,
  onOpenChange,
  spaces,
  choices,
  setChoice,
  complete,
  onContinue,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  spaces: OwnedSpace[]
  choices: Choices
  setChoice: (spaceId: string, value: string) => void
  complete: boolean
  onContinue: () => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-base">
            O que fazer com seus espaços?
          </DialogTitle>
          <DialogDescription className="text-pretty">
            {spaces.length === 1
              ? "Este espaço é seu"
              : "Estes espaços são seus"}
            . Transfira para outro membro ou exclua junto com a conta.
          </DialogDescription>
        </DialogHeader>

        <ul className="flex flex-col divide-y rounded-lg border">
          {spaces.map((space) => (
            <PlanRow
              key={space.id}
              space={space}
              choice={choiceFor(space, choices)}
              onChange={(value) => setChoice(space.id, value)}
            />
          ))}
        </ul>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="h-11 rounded-lg sm:h-10"
            onClick={() => onOpenChange(false)}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            size="lg"
            className="h-11 rounded-lg sm:h-10"
            disabled={!complete}
            onClick={onContinue}
          >
            Continuar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function PlanRow({
  space,
  choice,
  onChange,
}: {
  space: OwnedSpace
  choice: string | undefined
  onChange: (value: string) => void
}) {
  const items = [
    ...space.candidates.map((candidate) => ({
      value: `${TRANSFER}${candidate.memberId}`,
      label: `Transferir para ${candidate.name}`,
    })),
    { value: DELETE, label: "Excluir espaço" },
  ]
  const onlyDelete = space.candidates.length === 0
  const members = `${space.memberCount} ${space.memberCount === 1 ? "membro" : "membros"}`

  return (
    <li className="flex flex-col gap-3 p-3 sm:p-4">
      <div className="flex items-center gap-3">
        <SpaceLogo name={space.name} logo={space.logo} size="md" />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-medium">{space.name}</span>
          <span className="font-mono text-xs text-muted-foreground tabular-nums">
            {members}
          </span>
        </div>
        {choice ? (
          <Badge
            key={choice === DELETE ? "delete" : "transfer"}
            variant={choice === DELETE ? "destructive" : "secondary"}
            className="animate-message-in"
          >
            {choice === DELETE ? "Será excluído" : "Será transferido"}
          </Badge>
        ) : null}
      </div>
      {onlyDelete ? (
        <p className="text-xs text-pretty text-muted-foreground">
          Não há outros membros para assumir este espaço, então ele será
          excluído.
        </p>
      ) : (
        <Select
          value={choice ?? null}
          onValueChange={(next) => {
            if (next !== null) onChange(next)
          }}
          items={items}
        >
          <SelectTrigger
            aria-label={`O que fazer com ${space.name}`}
            className="w-full max-md:h-11 max-md:text-base"
          >
            <SelectValue placeholder="Escolha o que fazer" />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            {items.map((item) => (
              <SelectItem
                key={item.value}
                value={item.value}
                className="max-md:min-h-11"
              >
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </li>
  )
}
