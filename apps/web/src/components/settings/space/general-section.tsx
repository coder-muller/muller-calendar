import { useEffect, useRef, useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { IconDice5, IconCheck } from "@tabler/icons-react"
import { useForm, useWatch } from "react-hook-form"
import { z } from "zod"

import { Button } from "@workspace/ui/components/button"

import { SubmitButton } from "@/components/auth/submit-button"
import { FormError, TextField } from "@/components/auth/text-field"
import { LogoPreview } from "@/components/settings/space/logo-preview"
import { SettingsSection } from "@/components/spaces/settings-section"
import { apiErrorMessage } from "@/lib/api"
import { randomSpaceLogo } from "@/lib/spaces/logo"
import { useUpdateSpace } from "@/lib/spaces/space-mutations"
import { spaceLogoSchema, spaceNameSchema } from "@/lib/spaces/schemas"
import type { SpaceSummary } from "@/lib/spaces/types"

const schema = z.object({ name: spaceNameSchema, logo: spaceLogoSchema })
type Input = z.input<typeof schema>
type Output = z.output<typeof schema>

/** Loads an image ahead of showing it, so the crossfade never flashes initials. */
function preload(url: string): Promise<void> {
  return new Promise((resolve) => {
    const image = new Image()
    image.referrerPolicy = "no-referrer"
    image.addEventListener("load", () => resolve())
    image.addEventListener("error", () => resolve())
    image.src = url
    // Never keep the person waiting on a slow image host.
    setTimeout(resolve, 1500)
  })
}

export function GeneralSection({
  space,
  canEdit,
}: {
  space: SpaceSummary
  canEdit: boolean
}) {
  const update = useUpdateSpace()
  const [drawKey, setDrawKey] = useState(0)
  const [drawing, setDrawing] = useState(false)
  const [saved, setSaved] = useState(false)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const {
    register,
    control,
    handleSubmit,
    setValue,
    setError,
    reset,
    formState: { errors, isDirty },
  } = useForm<Input, unknown, Output>({
    resolver: zodResolver(schema),
    defaultValues: { name: space.name, logo: space.logo ?? "" },
  })

  const [name, logo] = useWatch({ control, name: ["name", "logo"] })
  const previewLogo = (logo ?? "").trim()

  // Someone else (or another tab) changed the space: follow it, unless I am typing.
  useEffect(() => {
    if (!isDirty) reset({ name: space.name, logo: space.logo ?? "" })
  }, [space.name, space.logo, isDirty, reset])

  async function draw() {
    setDrawing(true)
    const next = randomSpaceLogo()
    await preload(next)
    if (!mounted.current) return
    setSaved(false)
    setValue("logo", next, { shouldDirty: true, shouldValidate: true })
    setDrawKey((key) => key + 1)
    setDrawing(false)
  }

  async function onSubmit(values: Output) {
    try {
      await update.mutateAsync({ name: values.name, logo: values.logo })
      reset({ name: values.name, logo: values.logo })
      setSaved(true)
    } catch (failure) {
      setError("root", {
        message: apiErrorMessage(
          failure,
          "Não foi possível salvar. Tente novamente."
        ),
      })
    }
  }

  const pending = update.isPending

  return (
    <form noValidate onSubmit={handleSubmit(onSubmit)}>
      <SettingsSection
        title="Geral"
        description={
          canEdit
            ? "O nome e o logo aparecem para todos os membros."
            : "Somente quem tem permissão para editar o espaço pode alterar estes dados."
        }
        footer={
          canEdit ? (
            <>
              <output
                className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-opacity duration-200 ease-out-strong data-[show=false]:opacity-0 motion-reduce:transition-none"
                data-show={saved && !isDirty}
              >
                {saved && !isDirty ? (
                  <>
                    <IconCheck className="size-4" aria-hidden />
                    Salvo
                  </>
                ) : null}
              </output>
              <SubmitButton
                pending={pending}
                disabled={!isDirty}
                className="w-auto px-5 sm:h-10"
              >
                Salvar
              </SubmitButton>
            </>
          ) : undefined
        }
      >
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:gap-6">
          <LogoPreview
            name={name?.trim() || space.name}
            logo={previewLogo === "" ? null : previewLogo}
            drawKey={drawKey}
          />
          <div className="grid min-w-0 flex-1 gap-4">
            <TextField
              id="space-name"
              label="Nome do espaço"
              autoComplete="off"
              readOnly={!canEdit}
              disabled={pending}
              error={errors.name}
              className="max-md:text-base"
              {...register("name", { onChange: () => setSaved(false) })}
            />
            <TextField
              id="space-logo"
              label="Endereço do logo"
              type="url"
              inputMode="url"
              autoComplete="off"
              placeholder="https://"
              readOnly={!canEdit}
              disabled={pending}
              error={errors.logo}
              className="max-md:text-base"
              description={
                canEdit
                  ? "Cole o endereço de uma imagem ou sorteie um logo."
                  : undefined
              }
              {...register("logo", { onChange: () => setSaved(false) })}
            />
            {canEdit ? (
              <div>
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  className="h-11 rounded-lg sm:h-9"
                  disabled={pending || drawing}
                  onClick={() => void draw()}
                >
                  <IconDice5 aria-hidden />
                  Sortear logo
                </Button>
              </div>
            ) : null}
            <FormError error={errors.root} />
          </div>
        </div>
      </SettingsSection>
    </form>
  )
}
