import { LazyMotion, domAnimation, useReducedMotion } from "motion/react"

import { AccessDemo } from "./access-demo"
import { DetailsList } from "./details-list"
import { ExportDemo } from "./export-demo"
import { HistoryDemo } from "./history-demo"
import { LandingCta } from "./landing-cta"
import { LandingHero } from "./landing-hero"
import { LandingNav } from "./landing-nav"
import { SearchDemo } from "./search-demo"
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
  const reduce = useReducedMotion() ?? false

  return (
    <div
      data-event-palette={vivid ? "vivid" : "soft"}
      className="min-h-dvh overflow-x-clip bg-background text-foreground"
    >
      <LandingNav />
      <main>
        <LandingHero />
        <AccessDemo reduce={reduce} />
        <SearchDemo reduce={reduce} />
        <HistoryDemo reduce={reduce} />
        <ExportDemo reduce={reduce} />
        <DetailsList />
        <LandingCta />
      </main>
    </div>
  )
}
