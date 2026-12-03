import { useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm, useWatch } from "react-hook-form"
import { z } from "zod"
import { IconDice5 } from "@tabler/icons-react"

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
 * squircle (the default for every space) and "Sortear logo" draws another;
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

  // Off in a dialog: it sends its initial focus to the name field itself.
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
      {/* Logo and name read as one object: the mark sits beside the field it
          belongs to, and pressing it draws another (the dice says so). */}
      <div className="flex items-start gap-3">
        <button
          type="button"
          aria-label="Sortear outro logo"
          disabled={isSubmitting}
          onClick={() => setLogo(randomSpaceLogo())}
          className="group/logo relative mt-5 shrink-0 rounded-[10px] transition-transform duration-150 ease-out-strong outline-none focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.96] disabled:opacity-60"
        >
          <SpaceLogo name={name || "Espaço"} logo={logo} size="lg" />
          <span
            aria-hidden
            className="absolute -right-1.5 -bottom-1.5 flex size-5 items-center justify-center rounded-full border bg-card text-muted-foreground shadow-xs transition-colors duration-150 group-hover/logo:text-foreground"
          >
            <IconDice5 className="size-3" />
          </span>
        </button>
        <div className="min-w-0 flex-1">
          <TextField
            id="space-name"
            label="Nome"
            placeholder="Família Silva"
            autoComplete="off"
            maxLength={SPACE_NAME_MAX}
            disabled={isSubmitting}
            error={errors.name}
            description="Toque no logo para sortear outro. Dá para mudar os dois depois."
            {...form.register("name")}
          />
        </div>
      </div>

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
