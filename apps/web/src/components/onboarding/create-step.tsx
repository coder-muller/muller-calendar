import { useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { IconDice5, IconPhoto } from "@tabler/icons-react"
import { AnimatePresence, m, useReducedMotion } from "motion/react"
import { useForm, useWatch } from "react-hook-form"
import { z } from "zod"

import { Button } from "@workspace/ui/components/button"

import { AuthTextButton } from "@/components/auth/auth-link"
import { SubmitButton } from "@/components/auth/submit-button"
import { FormError, TextField } from "@/components/auth/text-field"
import { useFocusFirstField } from "@/components/auth/use-focus-first-field"
import { OnboardingPane } from "@/components/onboarding/onboarding-stage"
import { useCreateFirstSpace } from "@/components/onboarding/use-onboarding-actions"
import { SpaceLogo } from "@/components/spaces/space-logo"
import { apiErrorMessage } from "@/lib/api"
import { EASE_OUT_STRONG } from "@/lib/motion"
import { randomSpaceLogo } from "@/lib/spaces/logo"
import {
  SPACE_NAME_MAX,
  spaceLogoSchema,
  spaceNameSchema,
} from "@/lib/spaces/schemas"

const schema = z.object({ name: spaceNameSchema, logo: spaceLogoSchema })

/** Resolves once the image is cached, or after `timeout` whatever happens. */
function preload(url: string, timeout = 1200) {
  return new Promise<void>((resolve) => {
    const image = new Image()
    const timer = window.setTimeout(resolve, timeout)
    const done = () => {
      window.clearTimeout(timer)
      resolve()
    }
    image.addEventListener("load", done)
    image.addEventListener("error", done)
    image.referrerPolicy = "no-referrer"
    image.src = url
  })
}

/**
 * The logo as it will be, updating while the name is typed (the monogram) and
 * crossfading when the image changes. Opacity (and a hair of scale) only.
 */
function LogoPreview({ name, logo }: { name: string; logo: string }) {
  const reduce = useReducedMotion() ?? false
  const valid = logo !== "" && spaceLogoSchema.safeParse(logo).success
  const shown = valid ? logo : null
  const hidden = reduce ? { opacity: 0 } : { opacity: 0, scale: 0.94 }

  return (
    <div className="relative size-14">
      <AnimatePresence initial={false} mode="popLayout">
        <m.div
          key={shown ?? "none"}
          className="absolute inset-0"
          initial={hidden}
          animate={{
            opacity: 1,
            scale: 1,
            transition: { duration: 0.2, ease: EASE_OUT_STRONG },
          }}
          exit={{
            ...hidden,
            transition: { duration: 0.14, ease: EASE_OUT_STRONG },
          }}
        >
          <SpaceLogo name={name || "Espaço"} logo={shown} size="xl" />
        </m.div>
      </AnimatePresence>
    </div>
  )
}

/**
 * "Crie seu espaço": the name, with the logo taking shape as it is typed.
 * The logo starts as a random DiceBear squircle; "Sortear logo" swaps it and
 * "Personalizar logo" opens the URL field for people who have their own.
 */
export function CreateStep({ onBack }: { onBack?: (() => void) | undefined }) {
  const reduce = useReducedMotion() ?? false
  const { create, wasCreated } = useCreateFirstSpace()
  const [drawing, setDrawing] = useState(false)
  const [turns, setTurns] = useState(0)
  const [custom, setCustom] = useState(false)
  // Lazy: a plain call would draw a new random logo on every render.
  const [initialLogo] = useState(randomSpaceLogo)
  const form = useForm<
    z.input<typeof schema>,
    unknown,
    z.output<typeof schema>
  >({
    resolver: zodResolver(schema),
    defaultValues: { name: "", logo: initialLogo },
  })
  const { errors, isSubmitting } = form.formState
  const name = useWatch({ control: form.control, name: "name" })
  const logo = useWatch({ control: form.control, name: "logo" })

  useFocusFirstField(() => form.setFocus("name"), { touchSafe: true })

  async function draw() {
    const next = randomSpaceLogo()
    setDrawing(true)
    setTurns((value) => value + 1)
    // Swap once the new image is there, so the crossfade never lands on a
    // monogram flash.
    await preload(next)
    form.setValue("logo", next, { shouldDirty: true, shouldValidate: true })
    setDrawing(false)
  }

  async function onSubmit(values: z.output<typeof schema>) {
    try {
      await create.mutateAsync({ name: values.name, logo: values.logo })
    } catch (error) {
      form.setError("root", {
        message: apiErrorMessage(
          error,
          wasCreated()
            ? "O espaço foi criado, mas não foi possível abri-lo. Tente novamente."
            : "Não foi possível criar o espaço. Tente novamente."
        ),
      })
    }
  }

  return (
    <OnboardingPane
      title="Crie seu espaço"
      description="É onde sua equipe se organiza. Você pode mudar tudo depois."
    >
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        noValidate
        className="flex flex-col gap-6"
      >
        <div className="flex flex-col items-center gap-3">
          <LogoPreview name={name} logo={logo} />
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="max-md:h-11"
              disabled={isSubmitting || drawing}
              onClick={() => void draw()}
            >
              <m.span
                aria-hidden
                className="inline-flex"
                initial={false}
                animate={{ rotate: reduce ? 0 : turns * 180 }}
                transition={{ duration: 0.28, ease: EASE_OUT_STRONG }}
              >
                <IconDice5 />
              </m.span>
              Sortear logo
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="max-md:h-11"
              aria-expanded={custom}
              aria-controls="space-logo-url-field"
              disabled={isSubmitting}
              onClick={() => setCustom((value) => !value)}
            >
              <IconPhoto aria-hidden />
              Personalizar logo
            </Button>
          </div>
        </div>

        <div className="flex flex-col gap-4">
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

          <div id="space-logo-url-field" hidden={!custom}>
            {custom ? (
              <div className="animate-message-in">
                <TextField
                  id="space-logo-url"
                  label="Endereço do logo"
                  type="url"
                  inputMode="url"
                  placeholder="https://exemplo.com/logo.png"
                  autoComplete="off"
                  spellCheck={false}
                  description="Deixe em branco para usar as iniciais do nome."
                  disabled={isSubmitting}
                  error={errors.logo}
                  {...form.register("logo")}
                />
              </div>
            ) : null}
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <FormError error={errors.root} />
          <SubmitButton pending={isSubmitting}>Criar espaço</SubmitButton>
          {onBack ? (
            <p className="pt-1 text-center">
              <AuthTextButton disabled={isSubmitting} onClick={onBack}>
                Voltar aos convites
              </AuthTextButton>
            </p>
          ) : null}
        </div>
      </form>
    </OnboardingPane>
  )
}
