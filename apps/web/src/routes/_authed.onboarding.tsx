import { createFileRoute } from "@tanstack/react-router"

import { OnboardingPage } from "@/components/onboarding/onboarding-page"

export type OnboardingSearch = { step?: "calendar" | "invite" }

/**
 * First space: outside the shell. `?step=calendar` is the step after creating
 * and `?step=invite` the one after that.
 */
export const Route = createFileRoute("/_authed/onboarding")({
  validateSearch: (search: Record<string, unknown>): OnboardingSearch =>
    search.step === "calendar" || search.step === "invite"
      ? { step: search.step }
      : {},
  component: OnboardingPage,
})
