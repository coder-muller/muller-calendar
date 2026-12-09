import { OWNER_LABEL_MAX, OWNER_LABEL_MIN } from "api/spaces-shared"
import { router, useLocalSearchParams } from "expo-router"
import { useState } from "react"
import { signUpSchema } from "web/auth/credential-schemas"

import { Button } from "@/components/button"
import { TextField } from "@/components/text-field"
import { Txt } from "@/components/txt"
import { useUpdateName } from "@/features/account/api"
import {
  useRenameOwnerLabel,
  useUpdateSpaceName,
} from "@/features/space-settings/api"
import { SheetFrame } from "@/features/space-settings/sheet"
import { useCurrentSpace } from "@/features/spaces/api"
import { errorMessage } from "@/lib/api"
import { authClient } from "@/lib/auth"

const SPACE_NAME_MAX = 60
const NAME_MAX = 64

type Field = "space" | "owner-label" | "name"

const COPY: Record<Field, { title: string; label: string; hint: string }> = {
  space: {
    title: "Nome do espaço",
    label: "Nome do espaço",
    hint: "Como as pessoas encontram o espaço.",
  },
  "owner-label": {
    title: "Nome do dono",
    label: "Nome do dono",
    hint: "Como a posição de quem é dono do espaço aparece para todos.",
  },
  name: {
    title: "Seu nome",
    label: "Nome",
    hint: "Como você aparece para as pessoas dos seus espaços.",
  },
}

/** The same rules as the web's forms, in the same words. */
function validate(field: Field, value: string): string | null {
  if (field === "name") {
    const result = signUpSchema.shape.name.safeParse(value)
    return result.success ? null : (result.error.issues[0]?.message ?? null)
  }
  const [min, max] =
    field === "space" ? [2, SPACE_NAME_MAX] : [OWNER_LABEL_MIN, OWNER_LABEL_MAX]
  if (value.length < min) return `O nome deve ter pelo menos ${min} caracteres`
  if (value.length > max) return `O nome deve ter no máximo ${max} caracteres`
  return null
}

/** One name, edited in a small sheet: the space's, the owner's title, or mine. */
export default function Rename() {
  const params = useLocalSearchParams<{ field?: string }>()
  const field: Field =
    params.field === "owner-label" || params.field === "name"
      ? params.field
      : "space"
  const current = useCurrentSpace()
  const { data: session } = authClient.useSession()
  const renameSpace = useUpdateSpaceName()
  const renameOwner = useRenameOwnerLabel()
  const renameMe = useUpdateName()
  const mutation =
    field === "space"
      ? renameSpace
      : field === "owner-label"
        ? renameOwner
        : renameMe

  const initial =
    field === "space"
      ? (current.data?.space.name ?? "")
      : field === "owner-label"
        ? (current.data?.space.ownerLabel ?? "")
        : (session?.user.name ?? "")
  const [value, setValue] = useState(initial)
  const [error, setError] = useState<string>()
  const copy = COPY[field]
  const max =
    field === "space"
      ? SPACE_NAME_MAX
      : field === "name"
        ? NAME_MAX
        : OWNER_LABEL_MAX

  function save() {
    const next = value.trim().replace(/\s+/g, " ")
    const problem = validate(field, next)
    if (problem) {
      setError(problem)
      return
    }
    if (next === initial) {
      router.back()
      return
    }
    const done = { onSuccess: () => router.back() }
    if (field === "space") renameSpace.mutate({ name: next }, done)
    else if (field === "owner-label") renameOwner.mutate({ label: next }, done)
    else renameMe.mutate({ name: next }, done)
  }

  return (
    <SheetFrame title={copy.title} busy={mutation.isPending}>
      <TextField
        label={copy.label}
        hideLabel
        value={value}
        onChangeText={(text) => {
          setValue(text)
          setError(undefined)
          mutation.reset()
        }}
        autoFocus
        autoCapitalize={field === "name" ? "words" : "sentences"}
        autoComplete={field === "name" ? "name" : "off"}
        textContentType={field === "name" ? "name" : "none"}
        returnKeyType="done"
        onSubmitEditing={save}
        maxLength={max + 10}
        editable={!mutation.isPending}
        error={
          error ??
          (mutation.error
            ? errorMessage(
                mutation.error,
                "Não foi possível salvar. Tente novamente."
              )
            : undefined)
        }
      />
      <Txt variant="footnote" tone="muted">
        {copy.hint}
      </Txt>
      <Button pending={mutation.isPending} onPress={save}>
        Salvar
      </Button>
    </SheetFrame>
  )
}
