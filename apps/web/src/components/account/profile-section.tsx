import { useEffect, useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"
import type { z } from "zod"

import { Button } from "@workspace/ui/components/button"
import {
  Field,
  FieldDescription,
  FieldLabel,
} from "@workspace/ui/components/field"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@workspace/ui/components/input-group"
import { Spinner } from "@workspace/ui/components/spinner"

import { ChangeEmailDialog } from "@/components/account/change-email-dialog"
import { FormError, TextField } from "@/components/auth/text-field"
import { siteName } from "@/lib/site"
import { MemberAvatar } from "@/components/spaces/member-avatar"
import { SettingsSection } from "@/components/spaces/settings-section"
import { useUpdateName } from "@/lib/account/mutations"
import { apiErrorMessage } from "@/lib/api"
import { nameFormSchema } from "@/components/account/schemas"
import { useSessionUser } from "@/lib/auth/use-session-user"

const FORM_ID = "profile-name-form"

/** "dezembro de 2026": the month is enough to say how long you've been here. */
const MEMBER_SINCE = new Intl.DateTimeFormat("pt-BR", {
  month: "long",
  year: "numeric",
})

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
      description={`Seu nome e seu e-mail no ${siteName}.`}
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
        {/* Identity first, read-only: who you are, then what you can edit. */}
        <div className="flex min-w-0 items-center gap-3.5">
          <MemberAvatar
            name={user.name}
            image={user.image}
            className="size-12 text-base"
          />
          <div className="flex min-w-0 flex-col gap-0.5">
            <p className="truncate text-sm font-medium">{user.name}</p>
            <p className="text-xs text-muted-foreground">
              No {siteName} desde{" "}
              <time dateTime={new Date(user.createdAt).toISOString()}>
                {MEMBER_SINCE.format(new Date(user.createdAt))}
              </time>
            </p>
          </div>
        </div>

        <form
          id={FORM_ID}
          noValidate
          onSubmit={form.handleSubmit(onSubmit)}
          className="flex flex-col gap-5"
        >
          <div className="flex flex-col gap-2">
            <TextField
              id="profile-name"
              label="Nome"
              autoComplete="name"
              description="Como você aparece para as pessoas dos seus espaços."
              error={errors.name}
              {...form.register("name", {
                onChange: () => {
                  setSaved(false)
                  if (errors.root) form.clearErrors("root")
                },
              })}
            />
            <FormError error={errors.root} />
          </div>

          <Field className="gap-1.5">
            <FieldLabel
              htmlFor="profile-email"
              className="text-xs text-muted-foreground"
            >
              E-mail
            </FieldLabel>
            {/* Read-only here; changing it is a confirmed flow, opened in place. */}
            <InputGroup className="h-11 rounded-lg">
              <InputGroupInput
                id="profile-email"
                type="email"
                value={user.email}
                readOnly
                aria-describedby="profile-email-hint"
                className="h-full px-3.5 text-muted-foreground"
              />
              <InputGroupAddon align="inline-end">
                <InputGroupButton
                  type="button"
                  size="sm"
                  className="rounded-md px-2.5 font-medium"
                  onClick={() => setEmailOpen(true)}
                >
                  Alterar
                </InputGroupButton>
              </InputGroupAddon>
            </InputGroup>
            <FieldDescription id="profile-email-hint" className="text-xs">
              Para trocar, confirmamos o atual e o novo endereço por código.
            </FieldDescription>
          </Field>
        </form>
      </div>

      <ChangeEmailDialog
        open={emailOpen}
        onOpenChange={setEmailOpen}
        currentEmail={user.email}
      />
    </SettingsSection>
  )
}
