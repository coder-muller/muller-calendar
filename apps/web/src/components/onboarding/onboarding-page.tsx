import { useState } from "react"
import type { AccessPresetKey } from "api/spaces-shared"
import { getRouteApi, useNavigate } from "@tanstack/react-router"
import { LazyMotion, domAnimation } from "motion/react"

import { cn } from "@workspace/ui/lib/utils"

import { ENTRANCE_MARK } from "@/components/auth/auth-motion"
import {
  AnimatedHeight,
  StepTransition,
  type StepDirection,
} from "@/components/auth/step-transition"
import { CalendarStep } from "@/components/onboarding/calendar-step"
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
 * Where each pane sits in the flow. The direction of a slide follows it, so
 * the browser's back and forward button slide the way the user is heading.
 */
const FLOW_ORDER: Readonly<Record<string, number>> = {
  create: 0,
  calendar: 1,
  invite: 2,
  sent: 3,
}

/**
 * First visit, outside the shell. Invitations first (when there are any),
 * then "Crie seu espaço", "Deixe o calendário do seu jeito", "Convide sua
 * equipe", then the app. Someone who joined by invitation skips all three.
 *
 * The steps after creating live in the URL (`?step=calendar`, then
 * `?step=invite`), which is what lets the route guard keep someone who now
 * has a space on this page, and makes the browser's back and forward move
 * between them. Panes slide forward and back inside one still frame; the
 * step indicator and the mark never move.
 */
export function OnboardingPage() {
  const entering = useEntering()
  const search = route.useSearch()
  const navigate = useNavigate()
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
  // What the invite step shows again after going back or fixing a failure.
  const [retry, setRetry] = useState<{
    emails: string[]
    preset: AccessPresetKey
  }>({ emails: [], preset: "basic" })

  const pending = invitations.data ?? []
  const inviting = search.step === "invite" && spaceId !== null
  const calendaring = search.step === "calendar" && spaceId !== null
  // An error loading the invitations must never block creating a space.
  const loading = invitations.isPending && !inviting

  const step = joined
    ? "joined"
    : calendaring
      ? "calendar"
      : results
        ? "sent"
        : inviting
          ? "invite"
          : loading
            ? "loading"
            : pending.length > 0 && !ownSpace
              ? "invitations"
              : "create"

  // Browser back and forward change the step without any handler of ours:
  // derive the direction from the flow order when the step changes.
  const [shown, setShown] = useState(step)
  if (shown !== step) {
    setShown(step)
    const from = FLOW_ORDER[shown]
    const to = FLOW_ORDER[step]
    if (from !== undefined && to !== undefined) {
      setDirection(to > from ? 1 : -1)
    }
  }

  const progress =
    step === "invite" || step === "sent" ? 3 : step === "calendar" ? 2 : 1
  const showProgress = step === "create" || progress > 1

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

            {step === "calendar" ? (
              <CalendarStep
                onContinue={() => {
                  setDirection(1)
                  void navigate({
                    to: "/onboarding",
                    search: { step: "invite" },
                  })
                }}
              />
            ) : null}

            {step === "invite" ? (
              <InviteStep
                initialEmails={retry.emails}
                initialPreset={retry.preset}
                onBack={(emails, preset) => {
                  setDirection(-1)
                  setRetry({ emails, preset })
                  void navigate({
                    to: "/onboarding",
                    search: { step: "calendar" },
                  })
                }}
                onSent={(sent, preset) => {
                  setDirection(1)
                  setRetry((last) => ({ ...last, preset }))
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
                  setRetry((last) => ({ ...last, emails }))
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
