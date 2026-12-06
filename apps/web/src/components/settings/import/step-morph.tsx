import {
  useEffect,
  useLayoutEffect,
  useRef,
  type ReactNode,
  type Ref,
} from "react"
import {
  animate,
  AnimatePresence,
  m,
  useIsPresent,
  useMotionValue,
  useReducedMotion,
  type AnimationPlaybackControls,
} from "motion/react"

import { cn } from "@workspace/ui/lib/utils"

import {
  morphDuration,
  STEP_ENTER,
  STEP_EXIT,
} from "@/components/settings/import/import-motion"
import { EASE_OUT_STRONG } from "@/lib/motion"

/** One step's content; while it leaves it can no longer be reached. */
function Step({
  stage,
  children,
  ref,
}: {
  stage: string
  children: ReactNode
  ref?: Ref<HTMLDivElement>
}) {
  const present = useIsPresent()
  return (
    <m.div
      ref={ref}
      data-step={stage}
      inert={present ? undefined : true}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: STEP_ENTER }}
      exit={{ opacity: 0, transition: STEP_EXIT }}
    >
      {children}
    </m.div>
  )
}

/**
 * The card that turns into each step. The only thing that animates layout is
 * this one container (its height, to the new content); the contents just
 * cross-fade, the old one leaving the flow at once so it never pushes the new.
 */
export function StepMorph({
  stage,
  label,
  className,
  sectionRef,
  children,
}: {
  stage: string
  label: string
  className?: string
  sectionRef?: Ref<HTMLElement>
  children: ReactNode
}) {
  const reduced = useReducedMotion()
  const reducedNow = useRef(reduced)
  useEffect(() => {
    reducedNow.current = reduced
  }, [reduced])
  const content = useRef<HTMLDivElement>(null)
  // "auto" until the first measure, then always an explicit px height: the
  // tween needs a real starting value, and the content never drives the card.
  const height = useMotionValue<number | "auto">("auto")

  useLayoutEffect(() => {
    const node = content.current
    if (!node) return undefined
    let last: number | null = null
    let tween: AnimationPlaybackControls | null = null

    const follow = (next: number) => {
      if (last !== null && Math.abs(last - next) < 0.5) return
      const duration =
        last === null || reducedNow.current ? 0 : morphDuration(next - last)
      last = next
      // A new step mid-tween retargets from where the card is right now.
      tween?.stop()
      if (duration === 0) height.set(next)
      else tween = animate(height, next, { duration, ease: EASE_OUT_STRONG })
    }

    follow(node.getBoundingClientRect().height)
    const observer = new ResizeObserver(([entry]) => {
      const size = entry?.borderBoxSize[0]?.blockSize
      if (size !== undefined) follow(size)
    })
    observer.observe(node)
    return () => {
      observer.disconnect()
      tween?.stop()
    }
  }, [height])

  return (
    <m.section
      ref={sectionRef}
      aria-label={label}
      // Layout is contained: the height tween re-lays out this card, not the page.
      className={cn(
        "box-content overflow-hidden rounded-xl border bg-card [contain:layout]",
        className
      )}
      style={{ height }}
    >
      {/* Natural height, so measuring it never depends on the tween. */}
      <div ref={content} className="relative">
        <AnimatePresence initial={false} mode="popLayout">
          <Step key={stage} stage={stage}>
            {children}
          </Step>
        </AnimatePresence>
      </div>
    </m.section>
  )
}
