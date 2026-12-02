import { useState } from "react"
import { getRouteApi, useRouter } from "@tanstack/react-router"

import { IconCircleCheck } from "@tabler/icons-react"
import { OutlineButton } from "@/components/auth/submit-button"
import { LogoMark } from "@/components/logo"
import { authClient } from "@/lib/auth/client"
import { invalidateSession } from "@/lib/auth/session"
import { siteName } from "@/lib/site"

const authedRoute = getRouteApi("/_authed")

const DATE = new Intl.DateTimeFormat("pt-BR", {
  day: "numeric",
  month: "short",
  year: "numeric",
})
const TIME = new Intl.DateTimeFormat("pt-BR", {
  hour: "2-digit",
  minute: "2-digit",
})

/** A moment, with the time in Geist Mono so the digits line up. */
function Moment({ value }: { value: Date | string }) {
  const date = new Date(value)

  return (
    <time dateTime={date.toISOString()}>
      {DATE.format(date)}{" "}
      <span className="font-mono tabular-nums">{TIME.format(date)}</span>
    </time>
  )
}

/**
 * The signed-in area, for now only to prove the session works: who you are,
 * whether the email is confirmed, how long this session lasts, and the way out.
 */
export function AppPage() {
  const { session } = authedRoute.useRouteContext()
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  const { user } = session

  async function signOut() {
    setPending(true)
    setFailed(false)

    let signedOut = false

    try {
      const { error } = await authClient.signOut()
      signedOut = !error
    } catch {
      // Same outcome as an error response: the session is still there.
    }

    if (signedOut) {
      invalidateSession()
      // Outside the try: a failed navigation is not a failed sign-out.
      await router.navigate({ to: "/sign-in", replace: true })
      return
    }

    setFailed(true)
    setPending(false)
  }

  return (
    <div className="flex min-h-svh flex-col px-6 pt-[max(env(safe-area-inset-top),1.5rem)] pb-[max(env(safe-area-inset-bottom),1.5rem)]">
      <header className="mx-auto flex w-full max-w-md items-center gap-2">
        <LogoMark className="size-5 text-foreground" />
        <span className="text-sm font-medium">{siteName}</span>
      </header>

      <main className="flex flex-1 items-center justify-center py-8">
        <section className="w-full max-w-md animate-rise rounded-2xl border bg-card p-6 [--rise:6px] sm:p-8">
          <div className="flex flex-col gap-1.5">
            <h1 className="text-2xl font-semibold text-balance [overflow-wrap:anywhere]">
              {user.name}
            </h1>
            <p className="text-sm [overflow-wrap:anywhere] text-muted-foreground">
              {user.email}
            </p>
            {user.emailVerified ? (
              <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                <IconCircleCheck aria-hidden className="size-3.5" />
                E-mail verificado
              </p>
            ) : null}
          </div>

          <dl className="mt-6 divide-y divide-border border-y text-sm">
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-muted-foreground">Sessão iniciada</dt>
              <dd>
                <Moment value={session.session.createdAt} />
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-muted-foreground">Expira em</dt>
              <dd>
                <Moment value={session.session.expiresAt} />
              </dd>
            </div>
          </dl>

          <div className="mt-6 flex flex-col gap-3">
            <OutlineButton pending={pending} onClick={signOut}>
              Sair
            </OutlineButton>
            {failed ? (
              <p
                role="alert"
                className="animate-message-in text-center text-xs text-destructive"
              >
                Não foi possível sair. Tente novamente.
              </p>
            ) : null}
          </div>
        </section>
      </main>
    </div>
  )
}
