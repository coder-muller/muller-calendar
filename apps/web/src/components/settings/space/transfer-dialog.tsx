import { useMemo, useState, type ReactNode } from "react"
import { IconSearch } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog"
import { Input } from "@workspace/ui/components/input"
import { cn } from "@workspace/ui/lib/utils"

import {
  AnimatedHeight,
  StepTransition,
  type StepDirection,
} from "@/components/auth/step-transition"
import { MemberAvatar } from "@/components/spaces/member-avatar"
import { RoleSelect } from "@/components/spaces/role-select"
import type { SpaceMember, SpaceRole } from "@/lib/spaces/types"

type Step = "member" | "after"

export type TransferChoice = {
  member: SpaceMember
  after: { type: "keep"; role: string } | { type: "leave" }
}

const ROW =
  "relative flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-left transition-colors duration-150 ease-out-strong has-checked:border-foreground/40 has-checked:bg-muted has-focus-visible:ring-3 has-focus-visible:ring-ring/50 has-disabled:cursor-not-allowed has-disabled:opacity-60 hover:bg-muted/60 motion-reduce:transition-none"

function MemberChoice({
  members,
  value,
  onChange,
}: {
  members: SpaceMember[]
  value: string
  onChange: (memberId: string) => void
}) {
  const [query, setQuery] = useState("")

  // The chosen member stays on screen (pinned first) when the search filters
  // them out, so the choice never disappears while it still counts.
  const visible = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase("pt-BR")
    if (!needle) return members

    const matches = members.filter((member) =>
      `${member.name} ${member.email}`
        .toLocaleLowerCase("pt-BR")
        .includes(needle)
    )
    const pinned = members.find((member) => member.id === value)
    return pinned && !matches.includes(pinned) ? [pinned, ...matches] : matches
  }, [members, query, value])

  return (
    <div className="grid gap-3">
      <div className="relative">
        <IconSearch
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          aria-label="Buscar membro"
          placeholder="Buscar por nome ou e-mail"
          autoComplete="off"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            // Enter in the search must not submit the step.
            if (event.key === "Enter") event.preventDefault()
          }}
          className="h-11 rounded-lg pl-9 max-md:text-base"
        />
      </div>
      <div
        role="radiogroup"
        aria-label="Quem assume o espaço"
        className="-mx-1 grid max-h-64 gap-1.5 overflow-y-auto px-1 py-1"
      >
        {visible.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Nenhum membro encontrado.
          </p>
        ) : (
          visible.map((member) => (
            <label
              key={member.id}
              htmlFor={`transfer-member-${member.id}`}
              className={ROW}
            >
              <input
                id={`transfer-member-${member.id}`}
                type="radio"
                name="transfer-member"
                value={member.id}
                checked={value === member.id}
                onChange={() => onChange(member.id)}
                className="peer sr-only"
              />
              <span
                aria-hidden
                className="flex size-4 shrink-0 items-center justify-center rounded-full border border-input bg-background transition-colors duration-150 ease-out-strong peer-checked:border-primary peer-checked:bg-primary after:size-1.5 after:scale-50 after:rounded-full after:bg-primary-foreground after:opacity-0 after:transition-[opacity,scale] after:duration-150 after:ease-out-strong peer-checked:after:scale-100 peer-checked:after:opacity-100 motion-reduce:transition-none motion-reduce:after:transition-none"
              />
              <MemberAvatar name={member.name} image={member.image} />
              <span className="grid min-w-0 flex-1">
                <span className="truncate text-sm font-medium">
                  {member.name}
                </span>
                <span className="truncate text-xs text-muted-foreground">
                  {member.email}
                </span>
              </span>
              <span className="shrink-0 text-xs text-muted-foreground">
                {member.roleLabel}
              </span>
            </label>
          ))
        )}
      </div>
    </div>
  )
}

function AfterChoice({
  roles,
  mode,
  role,
  onModeChange,
  onRoleChange,
}: {
  roles: SpaceRole[] | undefined
  mode: "keep" | "leave"
  role: string
  onModeChange: (mode: "keep" | "leave") => void
  onRoleChange: (role: string) => void
}) {
  return (
    <div
      role="radiogroup"
      aria-label="Depois da transferência"
      className="grid gap-2"
    >
      <div
        className={cn(
          ROW,
          "flex-col items-stretch gap-3 py-3",
          mode === "keep" && "border-foreground/40 bg-muted"
        )}
      >
        {/* oxlint-disable-next-line jsx-a11y/label-has-associated-control */}
        <label
          htmlFor="transfer-after-keep"
          className="flex min-h-6 cursor-pointer items-start gap-3"
        >
          <input
            id="transfer-after-keep"
            type="radio"
            name="transfer-after"
            checked={mode === "keep"}
            onChange={() => onModeChange("keep")}
            className="mt-1 size-4 accent-foreground"
          />
          <span className="grid gap-0.5">
            <span className="text-sm font-medium">Continuar no espaço</span>
            <span className="text-xs text-muted-foreground">
              Você fica no espaço com o cargo que escolher abaixo.
            </span>
          </span>
        </label>
        <RoleSelect
          roles={roles}
          value={role}
          onValueChange={onRoleChange}
          disabled={mode !== "keep"}
          aria-label="Seu cargo depois da transferência"
        />
      </div>
      {/* oxlint-disable-next-line jsx-a11y/label-has-associated-control */}
      <label
        htmlFor="transfer-after-leave"
        className={cn(
          ROW,
          "items-start py-3",
          mode === "leave" && "border-foreground/40 bg-muted"
        )}
      >
        <input
          id="transfer-after-leave"
          type="radio"
          name="transfer-after"
          checked={mode === "leave"}
          onChange={() => onModeChange("leave")}
          className="mt-1 size-4 accent-foreground"
        />
        <span className="grid gap-0.5">
          <span className="text-sm font-medium">Sair do espaço</span>
          <span className="text-xs text-muted-foreground">
            Você perde o acesso assim que a transferência for concluída.
          </span>
        </span>
      </label>
    </div>
  )
}

/**
 * Steps one and two of an ownership transfer: who receives the space, then
 * what happens to me. The third step (confirm with the e-mailed code) is
 * `ConfirmWithCodeDialog`, opened by `onContinue`. The panes swap like the
 * auth steps: 12px slide, height follows, no stagger.
 */
export function TransferDialog({
  open,
  onOpenChange,
  ...rest
}: TransferDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {/* Mounted only while open, so every opening starts from the props. */}
        <TransferBody {...rest} close={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

type TransferDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  spaceName: string
  /** Everyone but me (the owner). */
  members: SpaceMember[]
  roles: SpaceRole[] | undefined
  initialMemberId: string | null
  onContinue: (choice: TransferChoice) => void
}

function TransferBody({
  close,
  spaceName,
  members,
  roles,
  initialMemberId,
  onContinue,
}: Omit<TransferDialogProps, "open" | "onOpenChange"> & {
  close: () => void
}) {
  const [step, setStep] = useState<Step>("member")
  const [direction, setDirection] = useState<StepDirection>(1)
  const [memberId, setMemberId] = useState(initialMemberId ?? "")
  const [mode, setMode] = useState<"keep" | "leave">("keep")
  const [pickedRole, setPickedRole] = useState("")

  // Default to "admin", the natural role for a former owner, else the first
  // one I can hand out.
  const assignable = (roles ?? []).filter(
    (item) => !item.isOwner && item.assignable
  )
  const role =
    pickedRole ||
    (assignable.find((item) => item.role === "admin") ?? assignable[0])?.role ||
    ""

  const member = members.find((item) => item.id === memberId) ?? null
  const canContinue =
    step === "member" ? member !== null : mode === "leave" || role !== ""

  function go(next: Step, dir: StepDirection) {
    setDirection(dir)
    setStep(next)
  }

  function submit() {
    if (!member || !canContinue) return
    if (step === "member") return go("after", 1)
    onContinue({
      member,
      after: mode === "leave" ? { type: "leave" } : { type: "keep", role },
    })
  }

  const pane: Record<Step, { title: string; description: ReactNode }> = {
    member: {
      title: "Quem assume o espaço?",
      description: (
        <>
          Escolha um membro de <strong>{spaceName}</strong>. A pessoa escolhida
          passa a ter controle total do espaço.
        </>
      ),
    },
    after: {
      title: "E você, depois disso?",
      description: member ? (
        <>
          <strong className="[overflow-wrap:anywhere]">{member.name}</strong>{" "}
          vai assumir a propriedade. Escolha o que acontece com a sua
          participação.
        </>
      ) : null,
    },
  }

  return (
    <>
      <form
        noValidate
        className="grid gap-6"
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
      >
        <AnimatedHeight>
          <StepTransition stepKey={step} direction={direction}>
            <div className="grid gap-5">
              <DialogHeader className="pr-8">
                <DialogTitle className="text-base leading-snug text-balance">
                  {pane[step].title}
                </DialogTitle>
                <DialogDescription className="text-pretty">
                  {pane[step].description}
                </DialogDescription>
              </DialogHeader>
              {step === "member" ? (
                <MemberChoice
                  members={members}
                  value={memberId}
                  onChange={setMemberId}
                />
              ) : (
                <AfterChoice
                  roles={roles}
                  mode={mode}
                  role={role}
                  onModeChange={setMode}
                  onRoleChange={setPickedRole}
                />
              )}
            </div>
          </StepTransition>
        </AnimatedHeight>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="h-11 rounded-lg sm:h-10"
            onClick={() => (step === "member" ? close() : go("member", -1))}
          >
            {step === "member" ? "Cancelar" : "Voltar"}
          </Button>
          <Button
            type="submit"
            size="lg"
            className="h-11 rounded-lg sm:h-10"
            disabled={!canContinue}
          >
            Continuar
          </Button>
        </DialogFooter>
      </form>
    </>
  )
}
