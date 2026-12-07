import { OWNER_LABEL_MAX } from "api/spaces-shared"

import { ImageField } from "@/components/images/image-field"
import { InlineTextField } from "@/components/settings/inline-text-field"
import { SettingsGroup, SettingsRow } from "@/components/settings/settings-rows"
import { SpaceLogo } from "@/components/spaces/space-logo"
import { apiErrorMessage } from "@/lib/api"
import { ownerLabelSchema, spaceNameSchema } from "@/lib/spaces/schemas"
import {
  useLogoOps,
  useRenameOwnerLabel,
  useUpdateSpace,
} from "@/lib/spaces/space-mutations"
import type { SpaceSummary } from "@/lib/spaces/types"

/** A save that fails surfaces the API's pt-BR reason, not a stack. */
function asSaveError(failure: unknown) {
  return new Error(
    apiErrorMessage(failure, "Não foi possível salvar. Tente novamente."),
    { cause: failure }
  )
}

/**
 * The space's logo and name, as two rows that edit in place. The logo is a
 * picture to send (cropped here), a drawn one or none, and every change
 * brings a way back in its toast; the name saves on Enter, on the check, or
 * when the field is left. Without permission to edit, both are only shown.
 */
export function GeneralSection({
  space,
  canEdit,
  isOwner,
}: {
  space: SpaceSummary & { ownerLabel: string }
  canEdit: boolean
  isOwner: boolean
}) {
  const update = useUpdateSpace()
  const renameOwner = useRenameOwnerLabel()
  const logoOps = useLogoOps()

  return (
    <SettingsGroup heading="Espaço">
      {canEdit ? (
        <ImageField
          kind="space"
          name={space.name}
          value={space.logo ?? null}
          ops={logoOps}
          className="px-4 py-4 sm:px-5"
        />
      ) : (
        <SettingsRow
          inline
          label="Logo"
          description="Aparece no seletor de espaços e nos convites."
        >
          <SpaceLogo name={space.name} logo={space.logo} size="lg" />
        </SettingsRow>
      )}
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
      {isOwner ? (
        <SettingsRow
          label="Nome do dono"
          description="Como a posição de quem é dono do espaço aparece para todos."
        >
          <InlineTextField
            label="Nome do dono"
            value={space.ownerLabel}
            schema={ownerLabelSchema}
            maxLength={OWNER_LABEL_MAX}
            onSave={async (label) => {
              try {
                await renameOwner.mutateAsync({ label })
              } catch (failure) {
                throw asSaveError(failure)
              }
            }}
          />
        </SettingsRow>
      ) : null}
    </SettingsGroup>
  )
}
