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

/** What the person agreed to when they pressed "Continuar". */
type Snapshot = { plan: AccountDeletionStep[]; spaces: OwnedSpace[] }

/** Drops transfers to someone who is no longer a candidate (or a space I no longer own). */
function validChoices(spaces: OwnedSpace[], choices: Choices): Choices {
  const kept: Choices = {}
  for (const space of spaces) {
    const choice = choices[space.id]
    if (choice === undefined) continue
    if (choice === DELETE) {
      kept[space.id] = choice
    } else if (
      choice.startsWith(TRANSFER) &&
      space.candidates.some(
        (candidate) => candidate.memberId === choice.slice(TRANSFER.length)
      )
    ) {
      kept[space.id] = choice
    }
  }
  return kept
}

/** Whether the agreed plan still matches what the server would accept. */
function planIsCurrent(spaces: OwnedSpace[], plan: AccountDeletionStep[]) {
  if (plan.length !== spaces.length) return false

  return plan.every((step) => {
    const space = spaces.find((item) => item.id === step.spaceId)
    if (!space) return false
    return step.action === "delete"
      ? true
      : space.candidates.some(
          (candidate) => candidate.memberId === step.memberId
        )
  })
}

const CHANGED_NOTICE =
  "Seus espaços mudaram enquanto você decidia. Revise o que fazer com cada um."

type Stage = "closed" | "plan" | "confirm"

export function DangerSection() {
  const user = useSessionUser()
  const owned = useOwnedSpaces()
  const deleteAccount = useDeleteAccount()
  const [stage, setStage] = useState<Stage>("closed")
  const [choices, setChoices] = useState<Choices>({})
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const spaces = owned.data ?? []
  const plan = toPlan(spaces, choices)

  // The owned spaces and their members are live data. If a chosen candidate
  // left, or a space appeared or went away, the choice is reset and the person
  // is sent back to the plan: a transfer must never quietly become a deletion.
  // (Adjusting state while rendering keeps this out of an effect.)
  if (owned.data && stage !== "closed") {
    const cleaned = validChoices(owned.data, choices)
    const choicesChanged =
      Object.keys(choices).length !== Object.keys(cleaned).length ||
      Object.keys(cleaned).some((id) => cleaned[id] !== choices[id])
    const planChanged =
      stage === "confirm" &&
      snapshot !== null &&
      !planIsCurrent(owned.data, snapshot.plan)

    if (choicesChanged || planChanged) {
      setChoices(cleaned)
      setNotice(CHANGED_NOTICE)
      if (planChanged) {
        setSnapshot(null)
        setStage("plan")
      }
    }
  }

  function start() {
    setNotice(null)
    if (spaces.length > 0) {
      setStage("plan")
    } else {
      setSnapshot({ plan: [], spaces: [] })
      setStage("confirm")
    }
  }

  function cancelPlan() {
    setChoices({})
    setNotice(null)
    setSnapshot(null)
    setStage("closed")
  }

  function continueToConfirm() {
    // Frozen here: what the code dialog lists and what is sent are this.
    setSnapshot({ plan: toPlan(spaces, choices), spaces })
    setNotice(null)
    setStage("confirm")
  }

  const blocked = owned.isPending || owned.isError

  return (
    <SettingsSection
      tone="danger"
      heading="Zona de perigo"
      title="Excluir conta"
      description="Apaga seu perfil e seu acesso a todos os espaços. Para os espaços que são seus, você escolhe transferir ou excluir."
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
        onOpenChange={(open) => {
          if (open) setStage("plan")
          else cancelPlan()
        }}
        spaces={spaces}
        choices={choices}
        notice={notice}
        setChoice={(spaceId, value) => {
          setNotice(null)
          setChoices((current) => ({ ...current, [spaceId]: value }))
        }}
        complete={plan.length === spaces.length}
        onContinue={continueToConfirm}
      />

      {stage === "confirm" && snapshot ? (
        <ConfirmWithCodeDialog
          open
          onOpenChange={(open) => {
            if (!open) {
              setSnapshot(null)
              setStage("closed")
            }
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
          onConfirm={({ code }) =>
            deleteAccount.mutateAsync({ plan: snapshot.plan, code })
          }
        >
          <Outcomes snapshot={snapshot} />
        </ConfirmWithCodeDialog>
      ) : null}
    </SettingsSection>
  )
}

/** What will happen to each space, as agreed in the plan. */
function Outcomes({ snapshot }: { snapshot: Snapshot }) {
  if (snapshot.spaces.length === 0) return null

  return (
    <ul
      aria-label="O que acontece com seus espaços"
      className="flex flex-col divide-y rounded-lg border"
    >
      {snapshot.spaces.map((space) => {
        const step = snapshot.plan.find((item) => item.spaceId === space.id)
        const receiver =
          step?.action === "transfer"
            ? space.candidates.find(
                (candidate) => candidate.memberId === step.memberId
              )
            : undefined

        return (
          <li key={space.id} className="flex items-center gap-3 p-3">
            <SpaceLogo name={space.name} logo={space.logo} size="sm" />
            <span className="min-w-0 flex-1 truncate text-sm font-medium">
              {space.name}
            </span>
            <span
              className={
                receiver
                  ? "shrink-0 text-xs text-muted-foreground"
                  : "shrink-0 text-xs font-medium text-destructive"
              }
            >
              {receiver ? `Transferido para ${receiver.name}` : "Será excluído"}
            </span>
          </li>
        )
      })}
    </ul>
  )
}

function PlanDialog({
  open,
  onOpenChange,
  spaces,
  choices,
  notice,
  setChoice,
  complete,
  onContinue,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  spaces: OwnedSpace[]
  choices: Choices
  notice: string | null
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

        {notice ? (
          <p role="alert" className="text-sm text-pretty text-destructive">
            {notice}
          </p>
        ) : null}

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
            className="h-11 rounded-lg sm:h-8 sm:px-3"
            onClick={() => onOpenChange(false)}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            size="lg"
            className="h-11 rounded-lg sm:h-8 sm:px-3"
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
