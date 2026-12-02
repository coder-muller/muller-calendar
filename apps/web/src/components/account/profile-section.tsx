import { useEffect, useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"
import type { z } from "zod"

import { Button } from "@workspace/ui/components/button"
import { Spinner } from "@workspace/ui/components/spinner"

import { ChangeEmailDialog } from "@/components/account/change-email-dialog"
import { formatDate } from "@/components/account/user-agent"
import { FormError, TextField } from "@/components/auth/text-field"
import { MemberAvatar } from "@/components/spaces/member-avatar"
import { SettingsSection } from "@/components/spaces/settings-section"
import { useUpdateName } from "@/lib/account/mutations"
import { apiErrorMessage } from "@/lib/api"
import { nameFormSchema } from "@/components/account/schemas"
import { useSessionUser } from "@/lib/auth/use-session-user"

const FORM_ID = "profile-name-form"

export function ProfileSection() {
  const user = useSessionUser()

  if (!user) return null

  return <ProfileBody user={user} />
}

function ProfileBody({
  user,
}: {
  user: NonNullable<ReturnType<typeof useSessionUser>>
}) {
  const [saved, setSaved] = useState(false)
  const [emailOpen, setEmailOpen] = useState(false)
  const update = useUpdateName()
  const form = useForm<
    z.input<typeof nameFormSchema>,
    unknown,
    z.output<typeof nameFormSchema>
  >({
    resolver: zodResolver(nameFormSchema),
    defaultValues: { name: user.name },
  })
  const { errors, isDirty } = form.formState
  const { reset } = form

  // The name changed elsewhere (another tab, a refreshed session): follow it,
  // unless I am typing.
  useEffect(() => {
    if (!isDirty) reset({ name: user.name })
  }, [user.name, isDirty, reset])

  async function onSubmit({ name }: z.output<typeof nameFormSchema>) {
    try {
      await update.mutateAsync({ name })
      form.reset({ name })
      setSaved(true)
    } catch (failure) {
      form.setError("root", {
        message: apiErrorMessage(
          failure,
          "Não foi possível salvar o nome. Tente novamente."
        ),
      })
    }
  }

  return (
    <SettingsSection
      title="Perfil"
      description="Como você aparece para as outras pessoas nos seus espaços."
      footer={
        <>
          <output className="mr-auto text-xs text-muted-foreground">
            {saved && !isDirty ? (
              <span className="animate-message-in">Nome atualizado.</span>
            ) : null}
          </output>
          <Button
            type="submit"
            form={FORM_ID}
            size="lg"
            className="h-11 rounded-lg sm:h-9"
            disabled={!isDirty || update.isPending}
            aria-busy={update.isPending || undefined}
          >
            {update.isPending ? (
              <Spinner role="presentation" aria-hidden />
            ) : null}
            Salvar
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-6">
        <div className="flex items-center gap-4">
          <MemberAvatar
            name={user.name}
            image={user.image}
            className="size-14 text-lg"
          />
          <form
            id={FORM_ID}
            noValidate
            onSubmit={form.handleSubmit(onSubmit)}
            className="flex min-w-0 flex-1 flex-col gap-2"
          >
            <TextField
              id="profile-name"
              label="Nome"
              autoComplete="name"
              error={errors.name}
              {...form.register("name", {
                onChange: () => {
                  setSaved(false)
                  if (errors.root) form.clearErrors("root")
                },
              })}
            />
            <FormError error={errors.root} />
          </form>
        </div>

        <dl className="grid gap-5 border-t pt-5 sm:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-1.5">
            <dt className="text-xs text-muted-foreground">E-mail</dt>
            <dd className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-sm [overflow-wrap:anywhere]">
                {user.email}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 rounded-lg max-sm:h-11"
                onClick={() => setEmailOpen(true)}
              >
                Alterar e-mail
              </Button>
            </dd>
          </div>
          <div className="flex flex-col gap-1.5">
            <dt className="text-xs text-muted-foreground">Membro desde</dt>
            <dd className="font-mono text-sm tabular-nums">
              {formatDate(user.createdAt)}
            </dd>
          </div>
        </dl>
      </div>

      <ChangeEmailDialog
        open={emailOpen}
        onOpenChange={setEmailOpen}
        currentEmail={user.email}
      />
    </SettingsSection>
  )
}
