import { useEffect, useRef } from "react"

import { Button } from "@workspace/ui/components/button"

import { OnboardingPane } from "@/components/onboarding/onboarding-stage"
import { SpaceLogo } from "@/components/spaces/space-logo"

/** How long the confirmation stays before the app opens by itself. */
const HOLD_MS = 1400

/**
 * The short success moment after accepting: the space, a plain sentence, and
 * the app opening on its own. The button is there for whoever does not want
 * to wait.
 */
export function JoinedStep({
  name,
  logo,
  onContinue,
}: {
  name: string
  logo: string | null
  onContinue: () => void
}) {
  const latest = useRef(onContinue)

  useEffect(() => {
    latest.current = onContinue
  })

  useEffect(() => {
    const timer = window.setTimeout(() => latest.current(), HOLD_MS)
    return () => window.clearTimeout(timer)
  }, [])

  return (
    <OnboardingPane
      title="Você entrou"
      description={
        <>
          Agora você faz parte de{" "}
          <strong className="font-medium text-foreground">{name}</strong>.
        </>
      }
    >
      <output className="flex flex-col items-center gap-6">
        <SpaceLogo name={name} logo={logo} size="xl" />
        <Button
          size="lg"
          className="h-11 w-full rounded-lg"
          onClick={onContinue}
        >
          Ir para o espaço
        </Button>
      </output>
    </OnboardingPane>
  )
}
