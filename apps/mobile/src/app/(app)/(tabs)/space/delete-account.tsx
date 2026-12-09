import { useState } from "react"
import { StyleSheet, View } from "react-native"
import { KeyboardAwareScrollView } from "react-native-keyboard-controller"

import { Button } from "@/components/button"
import { ListRow, ListSection } from "@/components/grouped-list"
import { Txt } from "@/components/txt"
import {
  useDeleteAccount,
  useOwnedSpaces,
  type AccountDeletionStep,
  type OwnedSpace,
} from "@/features/account/api"
import { CodeConfirm } from "@/features/account/code-confirm"
import {
  Initials,
  LoadState,
  screenStyles,
} from "@/features/space-settings/parts"
import { isApiError } from "@/lib/api"
import { authClient } from "@/lib/auth"

const DELETE = "delete"
const TRANSFER = "transfer:"

/** `spaceId -> "delete" | "transfer:<memberId>"`. */
type Choices = Record<string, string | undefined>

const CHANGED_NOTICE =
  "Seus espaços mudaram enquanto você decidia. Revise o que fazer com cada um."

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

/** Drops transfers to someone who is no longer a candidate. */
function validChoices(spaces: OwnedSpace[], choices: Choices): Choices {
  const kept: Choices = {}
  for (const space of spaces) {
    const choice = choices[space.id]
    if (choice === undefined) continue
    if (
      choice === DELETE ||
      space.candidates.some(
        (candidate) => `${TRANSFER}${candidate.memberId}` === choice
      )
    ) {
      kept[space.id] = choice
    }
  }
  return kept
}

/** What the person agreed to on "Continuar". */
type Snapshot = { plan: AccountDeletionStep[]; spaces: OwnedSpace[] }

/**
 * Deletes my account. Spaces I own need a plan first (the API refuses a plan
 * that misses one, `PLAN_INCOMPLETE`): hand each to a member or delete it.
 * Then my e-mail typed and the e-mailed code.
 */
export default function DeleteAccount() {
  const { data: session } = authClient.useSession()
  const owned = useOwnedSpaces()
  const remove = useDeleteAccount()
  const [choices, setChoices] = useState<Choices>({})
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const spaces = owned.data ?? []
  const plan = toPlan(spaces, choices)

  // Live data: a candidate who left resets that choice, so a transfer never
  // quietly becomes a deletion (adjusting state while rendering, no effect).
  if (owned.data && !snapshot) {
    const cleaned = validChoices(owned.data, choices)
    if (Object.keys(cleaned).length !== Object.keys(choices).length) {
      setChoices(cleaned)
      setNotice(CHANGED_NOTICE)
    }
  }

  const email = session?.user.email ?? ""
  let body
  if (!owned.data) {
    body = (
      <LoadState
        error={owned.isError}
        message="Não foi possível verificar seus espaços"
        onRetry={() => void owned.refetch()}
      />
    )
  } else if (snapshot || spaces.length === 0) {
    const agreed = snapshot ?? { plan: [], spaces: [] }
    body = (
      <CodeConfirm
        action="delete-account"
        title="Excluir sua conta?"
        description="Sua conta e seus dados serão apagados para sempre. Digite seu e-mail para receber o código de confirmação."
        confirmLabel="Excluir conta"
        confirmName={{
          expected: email,
          label: "Digite seu e-mail para confirmar",
          email: true,
        }}
        onConfirm={async ({ code }) => {
          try {
            return await remove.mutateAsync({ plan: agreed.plan, code })
          } catch (failure) {
            // The spaces changed on the server: back to the plan.
            if (
              isApiError(failure) &&
              (failure.code === "PLAN_INCOMPLETE" ||
                failure.code === "INVALID_TRANSFER_TARGET")
            ) {
              setSnapshot(null)
              setNotice(CHANGED_NOTICE)
              void owned.refetch()
            }
            throw failure
          }
        }}
        // Signed out by the mutation: the root layout shows sign-in.
        onDone={() => undefined}
      >
        {agreed.spaces.length > 0 ? (
          <ListSection title="O que acontece com seus espaços">
            {agreed.spaces.map((space) => {
              const step = agreed.plan.find((item) => item.spaceId === space.id)
              const receiver =
                step?.action === "transfer"
                  ? space.candidates.find(
                      (candidate) => candidate.memberId === step.memberId
                    )
                  : undefined
              return (
                <ListRow
                  key={space.id}
                  leading={
                    <Initials name={space.name} size={30} shape="square" />
                  }
                  title={space.name}
                  subtitle={
                    receiver
                      ? `Transferido para ${receiver.name}`
                      : "Será excluído"
                  }
                />
              )
            })}
          </ListSection>
        ) : null}
      </CodeConfirm>
    )
  } else {
    body = (
      <>
        <View style={styles.head}>
          <Txt variant="title" accessibilityRole="header">
            O que fazer com seus espaços?
          </Txt>
          <Txt tone="muted">
            {spaces.length === 1
              ? "Este espaço é seu"
              : "Estes espaços são seus"}
            . Transfira para outro membro ou exclua junto com a conta.
          </Txt>
          {notice ? (
            <Txt
              variant="footnote"
              tone="destructive"
              accessibilityRole="alert"
            >
              {notice}
            </Txt>
          ) : null}
        </View>
        {spaces.map((space) => {
          const choice = choiceFor(space, choices)
          const members = `${space.memberCount} ${space.memberCount === 1 ? "membro" : "membros"}`
          return (
            <ListSection
              key={space.id}
              title={`${space.name} · ${members}`}
              footer={
                space.candidates.length === 0
                  ? "Não há outros membros para assumir este espaço, então ele será excluído."
                  : undefined
              }
            >
              {space.candidates.map((candidate) => (
                <ListRow
                  key={candidate.memberId}
                  title={`Transferir para ${candidate.name}`}
                  subtitle={candidate.email}
                  subtitleLines={1}
                  checked={choice === `${TRANSFER}${candidate.memberId}`}
                  onPress={() => {
                    setNotice(null)
                    setChoices((current) => ({
                      ...current,
                      [space.id]: `${TRANSFER}${candidate.memberId}`,
                    }))
                  }}
                />
              ))}
              <ListRow
                title="Excluir espaço"
                tone="destructive"
                checked={choice === DELETE}
                onPress={
                  space.candidates.length === 0
                    ? undefined
                    : () => {
                        setNotice(null)
                        setChoices((current) => ({
                          ...current,
                          [space.id]: DELETE,
                        }))
                      }
                }
              />
            </ListSection>
          )
        })}
        <Button
          disabled={plan.length !== spaces.length}
          onPress={() => {
            setNotice(null)
            setSnapshot({ plan, spaces })
          }}
        >
          Continuar
        </Button>
      </>
    )
  }

  return (
    <KeyboardAwareScrollView
      bottomOffset={24}
      keyboardShouldPersistTaps="handled"
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={screenStyles.content}
    >
      {body}
    </KeyboardAwareScrollView>
  )
}

const styles = StyleSheet.create({
  head: { gap: 8 },
})
