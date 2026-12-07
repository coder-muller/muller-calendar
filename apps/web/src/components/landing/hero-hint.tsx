/*
 * The line under the hero window. Before the visitor touches the week it says
 * what the window can do; once they create or open an event it says that the
 * rest of the page now follows that event, and offers to put the week back.
 *
 * The two messages cross-fade in place (150ms, a 2px blur bridging them), so
 * the line never jumps. It arrives last in the hero timeline, after the wave.
 */
import { AnimatePresence, m } from "motion/react"

import { EASE_OUT_STRONG } from "@/lib/motion"

import { STORY_ID } from "./sample-week"
import { useStory } from "./story"

export function HeroHint({ reduce }: { reduce: boolean }) {
  const { story, storyId, dirty, reset } = useStory()
  const following = storyId !== STORY_ID && story
  const key = following ? `follow-${storyId}` : "idle"

  return (
    <m.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{
        duration: reduce ? 0.15 : 0.5,
        delay: reduce ? 0 : 1.1,
        ease: EASE_OUT_STRONG,
      }}
      className="mx-auto mt-6 flex min-h-11 max-w-[36rem] flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center text-sm text-muted-foreground"
    >
      <p aria-live="polite" className="grid text-balance">
        <AnimatePresence initial={false} mode="popLayout">
          <m.span
            key={key}
            initial={{ opacity: 0, filter: reduce ? "none" : "blur(2px)" }}
            animate={{ opacity: 1, filter: "blur(0px)" }}
            exit={{ opacity: 0, filter: reduce ? "none" : "blur(2px)" }}
            transition={{ duration: 0.15, ease: EASE_OUT_STRONG }}
            className="col-start-1 row-start-1"
          >
            {following ? (
              <>
                As seções abaixo agora mostram{" "}
                <span className="font-medium [overflow-wrap:anywhere] text-foreground">
                  “{story.title}”
                </span>
                .
              </>
            ) : (
              <>
                <span className="pointer-coarse:hidden">
                  Arraste na grade para criar um evento, ou clique em um para
                  ver os comandos.
                </span>
                <span className="hidden pointer-coarse:inline">
                  Toque na grade para criar um evento, ou em um evento para ver
                  os comandos.
                </span>
              </>
            )}
          </m.span>
        </AnimatePresence>
      </p>
      {dirty ? (
        <button
          type="button"
          onClick={reset}
          className="min-h-9 rounded-md px-2 font-medium text-foreground underline decoration-border underline-offset-4 transition-[text-decoration-color,scale] duration-150 ease-[var(--ease-out-strong)] outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.96] [@media(hover:hover)]:hover:decoration-foreground/40"
        >
          Restaurar a semana
        </button>
      ) : null}
    </m.div>
  )
}
