import { StartButton } from "@/components/start-button.tsx"

export function App() {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-10 px-6">
      <h1 className="text-3xl font-semibold whitespace-nowrap sm:text-[2.75rem]">
        Müller Calendar
      </h1>
      {/* No destination yet: sign-up comes in a later step. */}
      <StartButton />
    </main>
  )
}
