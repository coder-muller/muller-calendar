import { useState } from "react"
import { IconTrash } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"

import { ChangeEmailDialog } from "@/components/account/change-email-dialog"
import { nameFormSchema } from "@/components/account/schemas"
import { ImageAddress } from "@/components/settings/image-address"
import {
  EditableValue,
  InlineTextField,
} from "@/components/settings/inline-text-field"
import { SettingsGroup, SettingsRow } from "@/components/settings/settings-rows"
import { MemberAvatar } from "@/components/spaces/member-avatar"
import { useUpdateImage, useUpdateName } from "@/lib/account/mutations"
import { apiErrorMessage } from "@/lib/api"
import { useSessionUser } from "@/lib/auth/use-session-user"
import { toast } from "@/lib/toast"

/** The name rule of the account forms, as a single-value schema. */
const nameSchema = nameFormSchema.shape.name

export function ProfileSection() {
  const user = useSessionUser()

  if (!user) return null

  return <ProfileBody user={user} />
}

/**
 * Who you are, as rows: your identity first (read-only), then the name,
 * edited in place, and the e-mail, whose change is a confirmed flow opened
 * from its pencil.
 */
function ProfileBody({
  user,
}: {
  user: NonNullable<ReturnType<typeof useSessionUser>>
}) {
  const [emailOpen, setEmailOpen] = useState(false)
  const update = useUpdateName()
  const updateImage = useUpdateImage()

  async function saveImage(image: string | null) {
    try {
      await updateImage.mutateAsync({ image })
    } catch (failure) {
      throw new Error(
        apiErrorMessage(
          failure,
          "Não foi possível salvar a foto. Tente novamente."
        ),
        { cause: failure }
      )
    }
  }

  async function removeImage() {
    const previous = user.image ?? null
    try {
      await saveImage(null)
      toast.success("Foto removida", {
        action: {
          label: "Desfazer",
          onClick: () =>
            void saveImage(previous).catch((undo: unknown) =>
              toast.error(
                undo instanceof Error
                  ? undo.message
                  : "Não foi possível salvar."
              )
            ),
        },
      })
    } catch (failure) {
      toast.error(
        failure instanceof Error ? failure.message : "Não foi possível salvar."
      )
    }
  }

  return (
    <SettingsGroup heading="Perfil">
      <SettingsRow>
        <div className="flex min-w-0 flex-1 items-center gap-3.5">
          <MemberAvatar
            name={user.name}
            image={user.image}
            className="size-11 text-sm"
          />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{user.name}</p>
            <p className="truncate text-[13px] text-muted-foreground">
              {user.email}
            </p>
          </div>
        </div>
      </SettingsRow>
      <SettingsRow
        inline
        label="Foto"
        description="Aparece no seu menu e para as pessoas dos seus espaços."
      >
        {user.image ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Remover foto"
            disabled={updateImage.isPending}
            onClick={() => void removeImage()}
            className="rounded-lg text-muted-foreground hover:text-foreground max-sm:size-11"
          >
            <IconTrash aria-hidden className="size-4" />
          </Button>
        ) : null}
        <ImageAddress
          value={user.image ?? ""}
          onSave={(next) => saveImage(next === "" ? null : next)}
          triggerLabel="Usar o endereço de uma foto"
          saveLabel="Salvar endereço da foto"
          inputId="profile-image-url"
        />
        <MemberAvatar name={user.name} image={user.image} size="lg" />
      </SettingsRow>
      <SettingsRow
        label="Nome"
        description="Como você aparece para as pessoas dos seus espaços."
      >
        <InlineTextField
          label="Nome"
          value={user.name}
          schema={nameSchema}
          autoComplete="name"
          maxLength={64}
          onSave={async (name) => {
            try {
              await update.mutateAsync({ name })
            } catch (failure) {
              throw new Error(
                apiErrorMessage(
                  failure,
                  "Não foi possível salvar o nome. Tente novamente."
                ),
                { cause: failure }
              )
            }
          }}
        />
      </SettingsRow>
      <SettingsRow
        label="E-mail"
        description="Para trocar, confirmamos o atual e o novo por código."
      >
        <EditableValue
          label="E-mail"
          value={user.email}
          editLabel="Alterar e-mail"
          onEdit={() => setEmailOpen(true)}
        />
      </SettingsRow>

      <ChangeEmailDialog
        open={emailOpen}
        onOpenChange={setEmailOpen}
        currentEmail={user.email}
      />
    </SettingsGroup>
  )
}
