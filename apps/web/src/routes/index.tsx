import { createFileRoute, Link, redirect } from "@tanstack/react-router"

import { StartButton } from "@/components/start-button"
import { DEFAULT_AFTER_SIGN_IN } from "@/lib/auth/safe-next"
import { siteName } from "@/lib/site"

/** The home is for guests: a signed-in user goes straight to the app. */
export const Route = createFileRoute("/")({
  beforeLoad: async ({ context }) => {
    if (await context.getSession()) {
      throw redirect({ href: DEFAULT_AFTER_SIGN_IN, replace: true })
    }
  },
  component: HomePage,
})

function HomePage() {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-10 px-6">
      <h1 className="text-3xl font-semibold whitespace-nowrap sm:text-[2.75rem]">
        {siteName}
      </h1>
      <StartButton nativeButton={false} render={<Link to="/sign-in" />} />
    </main>
  )
}
