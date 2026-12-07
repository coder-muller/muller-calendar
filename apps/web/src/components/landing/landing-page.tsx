import { LazyMotion, domAnimation } from "motion/react"

import { LandingCta } from "./landing-cta"
import { LandingHero } from "./landing-hero"
import { LandingNav } from "./landing-nav"
import { StoryProvider, useStory } from "./story"

/**
 * The guest home. One event threads through it: the visitor creates or opens
 * it in the hero's week, then sees who can see it, finds it, rewinds it and
 * exports it (see story.tsx). Scoped LazyMotion keeps the animation features
 * out of the rest of the app's bundle.
 */
export function LandingPage() {
  return (
    <LazyMotion features={domAnimation} strict>
      <StoryProvider>
        <Page />
      </StoryProvider>
    </LazyMotion>
  )
}

function Page() {
  const { vivid } = useStory()

  return (
    <div
      data-event-palette={vivid ? "vivid" : "soft"}
      className="min-h-dvh overflow-x-clip bg-background text-foreground"
    >
      <LandingNav />
      <main>
        <LandingHero />
        <LandingCta />
      </main>
    </div>
  )
}
