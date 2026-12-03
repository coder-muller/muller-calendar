import { useEffect, useRef, useState } from "react"
import { IconDice5 } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import { Spinner } from "@workspace/ui/components/spinner"

import { ImageAddress } from "@/components/settings/image-address"
import { InlineTextField } from "@/components/settings/inline-text-field"
import { SettingsGroup, SettingsRow } from "@/components/settings/settings-rows"
import { LogoPreview } from "@/components/settings/space/logo-preview"
import { apiErrorMessage } from "@/lib/api"
import { randomSpaceLogo } from "@/lib/spaces/logo"
import { useUpdateSpace } from "@/lib/spaces/space-mutations"
import { spaceNameSchema } from "@/lib/spaces/schemas"
import type { SpaceSummary } from "@/lib/spaces/types"
import { toast } from "@/lib/toast"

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

/** A save that fails surfaces the API's pt-BR reason, not a stack. */
function asSaveError(failure: unknown) {
  return new Error(
    apiErrorMessage(failure, "Não foi possível salvar. Tente novamente."),
    { cause: failure }
  )
}

/**
 * The space's name and logo, as two rows that edit in place. Drawing a
 * logo saves it at once (with a way back in the toast); the name saves on
 * Enter, on the check, or when the field is left.
 */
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
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  async function saveLogo(next: string) {
    try {
      await update.mutateAsync({ logo: next })
      setDrawKey((key) => key + 1)
    } catch (failure) {
      throw asSaveError(failure)
    }
  }

  async function draw() {
    const previous = space.logo ?? ""
    setDrawing(true)
    const next = randomSpaceLogo()
    await preload(next)
    if (!mounted.current) return
    try {
      await saveLogo(next)
      toast.success("Logo atualizado", {
        action: {
          label: "Desfazer",
          onClick: () => void saveLogo(previous).catch(() => undefined),
        },
      })
    } catch (failure) {
      toast.error(
        failure instanceof Error ? failure.message : "Não foi possível salvar."
      )
    } finally {
      if (mounted.current) setDrawing(false)
    }
  }

  return (
    <SettingsGroup heading="Espaço">
      <SettingsRow
        inline
        label="Logo"
        description="Aparece no seletor de espaços e nos convites."
      >
        {canEdit ? (
          <>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Sortear outro logo"
              disabled={drawing}
              onClick={() => void draw()}
              className="rounded-lg text-muted-foreground hover:text-foreground max-sm:size-11"
            >
              {drawing ? (
                <Spinner aria-hidden />
              ) : (
                <IconDice5 aria-hidden className="size-4" />
              )}
            </Button>
            <ImageAddress
              value={space.logo ?? ""}
              onSave={saveLogo}
              triggerLabel="Usar o endereço de uma imagem"
              saveLabel="Salvar endereço do logo"
              inputId="space-logo-url"
            />
          </>
        ) : null}
        <LogoPreview
          name={space.name}
          logo={space.logo}
          drawKey={drawKey}
          size="lg"
        />
      </SettingsRow>
      <SettingsRow
        label="Nome"
        description={
          canEdit
            ? "Como as pessoas encontram o espaço."
            : "Só quem pode editar o espaço muda o nome."
        }
      >
        <InlineTextField
          label="Nome do espaço"
          value={space.name}
          schema={spaceNameSchema}
          readOnly={!canEdit}
          maxLength={60}
          onSave={async (name) => {
            try {
              await update.mutateAsync({ name })
            } catch (failure) {
              throw asSaveError(failure)
            }
          }}
        />
      </SettingsRow>
    </SettingsGroup>
  )
}
