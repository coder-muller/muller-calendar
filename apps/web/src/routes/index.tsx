import { createFileRoute, Link } from "@tanstack/react-router"

import { StartButton } from "@/components/start-button"
import { useSignedIn } from "@/lib/auth/use-signed-in"
import { siteName } from "@/lib/site"

export const Route = createFileRoute("/")({
  component: HomePage,
})

function HomePage() {
  const signedIn = useSignedIn()

  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-10 px-6">
      <h1 className="text-3xl font-semibold whitespace-nowrap sm:text-[2.75rem]">
        {siteName}
      </h1>
      <StartButton
        nativeButton={false}
        render={<Link to={signedIn ? "/app" : "/sign-in"} />}
      />
    </main>
  )
}
