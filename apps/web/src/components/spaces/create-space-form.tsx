import { zodResolver } from "@hookform/resolvers/zod"
import { useForm, useWatch } from "react-hook-form"
import { z } from "zod"

import { OutlineButton, SubmitButton } from "@/components/auth/submit-button"
import { useFocusFirstField } from "@/components/auth/use-focus-first-field"
import { FormError, TextField } from "@/components/auth/text-field"
import { ImageField } from "@/components/images/image-field"
import { useLocalLogo } from "@/components/images/use-local-logo"
import { apiErrorMessage } from "@/lib/api"
import { LOGO_NOT_SENT } from "@/lib/spaces/logo"
import { spaceNameSchema, SPACE_NAME_MAX } from "@/lib/spaces/schemas"
import { useCreateSpace } from "@/lib/spaces/space-mutations"
import { toast } from "@/lib/toast"

const schema = z.object({ name: spaceNameSchema })

/**
 * Name and logo of a new space. The logo starts as a random DiceBear
 * squircle (the default for every space); the person can draw another or
 * pick and crop a picture, which is sent right after the space is created.
 * On success the space is already active: `onCreated` decides where to go.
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
  const logo = useLocalLogo()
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
    let logoSent: boolean
    try {
      const result = await create.mutateAsync({
        name: values.name,
        logo: logo.drawn,
        logoBlob: logo.blob,
      })
      logoSent = result.logoSent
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
    if (!logoSent) toast.warning(LOGO_NOT_SENT)
  }

  return (
    <form
      onSubmit={form.handleSubmit(onSubmit)}
      noValidate
      className="flex flex-col gap-6"
    >
      <div className="flex flex-col gap-4">
        <TextField
          id="space-name"
          label="Nome"
          placeholder="Família Silva"
          autoComplete="off"
          maxLength={SPACE_NAME_MAX}
          disabled={isSubmitting}
          error={errors.name}
          description="Dá para mudar o nome e o logo depois."
          {...form.register("name")}
        />
        <ImageField
          disabled={isSubmitting}
          quiet
          kind="space"
          name={name || "Espaço"}
          value={logo.value}
          ops={logo.ops}
          description="Sorteamos um para você. Envie o seu, se preferir."
          className="rounded-xl border p-3.5"
        />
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
