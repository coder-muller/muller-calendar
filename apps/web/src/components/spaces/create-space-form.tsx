import { useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm, useWatch } from "react-hook-form"
import { z } from "zod"
import { IconDice5 } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"

import { OutlineButton, SubmitButton } from "@/components/auth/submit-button"
import { useFocusFirstField } from "@/components/auth/use-focus-first-field"
import { FormError, TextField } from "@/components/auth/text-field"
import { SpaceLogo } from "@/components/spaces/space-logo"
import { apiErrorMessage } from "@/lib/api"
import { randomSpaceLogo } from "@/lib/spaces/logo"
import { spaceNameSchema, SPACE_NAME_MAX } from "@/lib/spaces/schemas"
import { useCreateSpace } from "@/lib/spaces/space-mutations"

const schema = z.object({ name: spaceNameSchema })

/**
 * Name and logo of a new space. The logo starts as a random DiceBear
 * squircle (the default for every space) and "Sortear outro" draws another;
 * a custom URL is edited later in the space settings. On success the space
 * is already active: `onCreated` decides where to go next.
 */
export function CreateSpaceForm({
  onCreated,
  onCancel,
  submitLabel = "Criar espaço",
  autoFocus = false,
}: {
  onCreated: () => void | Promise<void>
  /** Shows a Cancel button beside the submit. */
  onCancel?: () => void
  submitLabel?: string
  autoFocus?: boolean
}) {
  const create = useCreateSpace()
  const [logo, setLogo] = useState(randomSpaceLogo)
  const form = useForm<
    z.input<typeof schema>,
    unknown,
    z.output<typeof schema>
  >({
    resolver: zodResolver(schema),
    defaultValues: { name: "" },
  })
  const { errors, isSubmitting } = form.formState

  // Off in a dialog: its own focus handling already lands on the name field.
  useFocusFirstField(
    () => {
      if (autoFocus) form.setFocus("name")
    },
    { touchSafe: true }
  )
  const name = useWatch({ control: form.control, name: "name" })

  async function onSubmit(values: z.output<typeof schema>) {
    try {
      await create.mutateAsync({ name: values.name, logo })
    } catch (error) {
      form.setError("root", {
        message: apiErrorMessage(
          error,
          "Não foi possível criar o espaço. Tente novamente."
        ),
      })
      return
    }

    await onCreated()
  }

  return (
    <form
      onSubmit={form.handleSubmit(onSubmit)}
      noValidate
      className="flex flex-col gap-6"
    >
      <div className="flex items-center gap-4">
        <SpaceLogo name={name || "Espaço"} logo={logo} size="xl" />
        <div className="flex min-w-0 flex-col items-start gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="max-md:h-11"
            disabled={isSubmitting}
            onClick={() => setLogo(randomSpaceLogo())}
          >
            <IconDice5 aria-hidden />
            Sortear outro logo
          </Button>
          <p className="text-xs text-muted-foreground">
            Você pode trocar o logo depois.
          </p>
        </div>
      </div>

      <TextField
        id="space-name"
        label="Nome do espaço"
        placeholder="Família Silva"
        autoComplete="off"
        maxLength={SPACE_NAME_MAX}
        disabled={isSubmitting}
        error={errors.name}
        {...form.register("name")}
      />

      <div className="flex flex-col gap-3">
        <FormError error={errors.root} />
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          {onCancel ? (
            <OutlineButton
              className="sm:w-auto"
              disabled={isSubmitting}
              onClick={onCancel}
            >
              Cancelar
            </OutlineButton>
          ) : null}
          <SubmitButton className="sm:w-auto" pending={isSubmitting}>
            {submitLabel}
          </SubmitButton>
        </div>
      </div>
    </form>
  )
}
