import { LazyMotion, domAnimation } from "motion/react"

import { FeatureBlocks } from "./feature-blocks"
import { LandingCta } from "./landing-cta"
import { LandingFooter } from "./landing-footer"
import { LandingHero } from "./landing-hero"
import { LandingNav } from "./landing-nav"

/**
 * The guest home: nav, hero with the product window, feature blocks, closing
 * call to action and footer. Scoped LazyMotion keeps the animation features
 * out of the rest of the app's bundle.
 */
export function LandingPage() {
  return (
    <LazyMotion features={domAnimation} strict>
      <div className="min-h-dvh overflow-x-clip bg-background text-foreground">
        <LandingNav />
        <main>
          <LandingHero />
          <FeatureBlocks />
          <LandingCta />
        </main>
        <LandingFooter />
      </div>
    </LazyMotion>
  )
}
