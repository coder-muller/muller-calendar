import { router } from "expo-router"
import { useState } from "react"

import { Button } from "@/components/button"
import { TextField } from "@/components/text-field"
import { Txt } from "@/components/txt"
import { SheetFrame } from "@/features/space-settings/sheet"
import { useCreateSpace } from "@/features/spaces/api"
import { errorMessage } from "@/lib/api"

const NAME_MAX = 60

/** A new space of mine; it becomes the active one at once. */
export default function NewSpace() {
  const create = useCreateSpace()
  const [name, setName] = useState("")
  const [error, setError] = useState<string>()

  function submit() {
    const trimmed = name.trim().replace(/\s+/g, " ")
    if (trimmed.length < 2) {
      setError("O nome deve ter pelo menos 2 caracteres")
      return
    }
    if (trimmed.length > NAME_MAX) {
      setError(`O nome deve ter no máximo ${NAME_MAX} caracteres`)
      return
    }
    create.mutate({ name: trimmed }, { onSuccess: () => router.back() })
  }

  return (
    <SheetFrame title="Novo espaço" busy={create.isPending}>
      <Txt tone="muted">
        Um espaço reúne os calendários e as pessoas com quem você trabalha.
      </Txt>
      <TextField
        label="Nome do espaço"
        value={name}
        onChangeText={(text) => {
          setName(text)
          setError(undefined)
          create.reset()
        }}
        placeholder="Escritório, Família, Clube…"
        autoFocus
        autoCapitalize="sentences"
        returnKeyType="done"
        onSubmitEditing={submit}
        maxLength={NAME_MAX + 10}
        editable={!create.isPending}
        error={
          error ??
          (create.error
            ? errorMessage(
                create.error,
                "Não foi possível criar o espaço. Tente novamente."
              )
            : undefined)
        }
      />
      <Button pending={create.isPending} onPress={submit}>
        Criar espaço
      </Button>
    </SheetFrame>
  )
}
