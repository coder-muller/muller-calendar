import { createFileRoute } from "@tanstack/react-router"

import { OnboardingPage } from "@/components/onboarding/onboarding-page"

/** First space: outside the shell, reachable only without any space. */
export const Route = createFileRoute("/_authed/onboarding")({
  component: OnboardingPage,
})
