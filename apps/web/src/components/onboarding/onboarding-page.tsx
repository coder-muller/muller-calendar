import { useState } from "react"
import { getRouteApi } from "@tanstack/react-router"
import { LazyMotion, domAnimation } from "motion/react"

import { cn } from "@workspace/ui/lib/utils"

import { ENTRANCE_MARK } from "@/components/auth/auth-motion"
import {
  AnimatedHeight,
  StepTransition,
  type StepDirection,
} from "@/components/auth/step-transition"
import { CreateStep } from "@/components/onboarding/create-step"
import { InviteResults, InviteStep } from "@/components/onboarding/invite-step"
import {
  InvitationsSkeleton,
  InvitationsStep,
} from "@/components/onboarding/invitations-step"
import { JoinedStep } from "@/components/onboarding/joined-step"
import {
  OnboardingShell,
  useEntering,
} from "@/components/onboarding/onboarding-stage"
import { StepIndicator } from "@/components/onboarding/step-indicator"
import { useFinishOnboarding } from "@/components/onboarding/use-onboarding-actions"
import { useMyInvitations } from "@/lib/spaces/queries"
import { useActiveSpaceId } from "@/lib/spaces/use-active-space-id"
import type { InviteResult } from "@/lib/spaces/types"

const route = getRouteApi("/_authed/onboarding")

/**
 * First visit, outside the shell. Invitations first (when there are any),
 * then "Crie seu espaço", then "Convide sua equipe", then the app.
 *
 * The step after creating lives in the URL (`?step=invite`), which is what
 * lets the route guard keep someone who now has a space on this page. Panes
 * slide forward and back inside one still frame; the step indicator and the
 * mark never move.
 */
export function OnboardingPage() {
  const entering = useEntering()
  const search = route.useSearch()
  const spaceId = useActiveSpaceId()
  const invitations = useMyInvitations()
  const finish = useFinishOnboarding()

  const [direction, setDirection] = useState<StepDirection>(1)
  const [ownSpace, setOwnSpace] = useState(false)
  const [joined, setJoined] = useState<{
    name: string
    logo: string | null
  } | null>(null)
  const [results, setResults] = useState<InviteResult[] | null>(null)
  const [retry, setRetry] = useState<string[]>([])

  const pending = invitations.data ?? []
  const inviting = search.step === "invite" && spaceId !== null
  // An error loading the invitations must never block creating a space.
  const loading = invitations.isPending && !inviting

  const step = joined
    ? "joined"
    : results
      ? "sent"
      : inviting
        ? "invite"
        : loading
          ? "loading"
          : pending.length > 0 && !ownSpace
            ? "invitations"
            : "create"

  const progress = step === "invite" || step === "sent" ? 2 : 1
  const showProgress = step === "create" || progress === 2

  return (
    <LazyMotion features={domAnimation} strict>
      <OnboardingShell entering={entering}>
        <div
          className={cn(
            "transition-opacity duration-200",
            showProgress ? "opacity-100" : "opacity-0",
            entering && ENTRANCE_MARK
          )}
          aria-hidden={!showProgress}
        >
          <StepIndicator current={progress} done={step === "sent"} />
        </div>

        <AnimatedHeight>
          <StepTransition stepKey={step} direction={direction}>
            {step === "loading" ? <InvitationsSkeleton /> : null}

            {step === "invitations" ? (
              <InvitationsStep
                invitations={pending}
                onJoined={setJoined}
                onCreateOwn={() => {
                  setDirection(1)
                  setOwnSpace(true)
                }}
              />
            ) : null}

            {step === "create" ? (
              <CreateStep
                onBack={
                  pending.length > 0
                    ? () => {
                        setDirection(-1)
                        setOwnSpace(false)
                      }
                    : undefined
                }
              />
            ) : null}

            {step === "invite" ? (
              <InviteStep
                initialEmails={retry}
                onSent={(sent) => {
                  setDirection(1)
                  setResults(sent)
                }}
                onSkip={() => void finish()}
              />
            ) : null}

            {step === "sent" && results ? (
              <InviteResults
                results={results}
                onFix={(emails) => {
                  setDirection(-1)
                  setRetry(emails)
                  setResults(null)
                }}
                onFinish={() => void finish()}
              />
            ) : null}

            {step === "joined" && joined ? (
              <JoinedStep
                name={joined.name}
                logo={joined.logo}
                onContinue={() => void finish()}
              />
            ) : null}
          </StepTransition>
        </AnimatedHeight>
      </OnboardingShell>
    </LazyMotion>
  )
}
