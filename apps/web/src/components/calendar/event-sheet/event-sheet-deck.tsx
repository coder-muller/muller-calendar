import { useEffect, useState, type ReactNode } from "react"

import { cn } from "@workspace/ui/lib/utils"

/**
 * A second card dealt on top of the event sheet (today: the history). The
 * event underneath stays mounted, so unsaved edits survive, and is `inert`
 * while covered. The motion lives in globals.css (`.deck-*`) as transitions on
 * `data-covered` / `data-open`, so opening and going back can be spammed and
 * each press retargets from wherever the card is.
 */
export type Deck = {
  open: boolean
  /** Changes with the event shown: a card for another event never slides out. */
  scope: number
  /** The id of the card's heading. */
  labelledBy: string
  onBack: () => void
  card: ReactNode
}

/** The card's slide out (240ms) plus a margin, before it is let go. */
const EXIT_MS = 280

/**
 * Whether the card is mounted: from the moment it opens until its exit has
 * played. Opening again mid-exit keeps the same card, which then reverses from
 * where it is, so there are never two of them. A new `scope` drops it at once.
 */
function useDeckPresence(deck: Deck | undefined): boolean {
  const open = deck?.open ?? false
  const scope = deck?.scope ?? null
  const [state, setState] = useState({ present: open, scope })

  let present = state.present
  if (state.scope !== scope) {
    present = open
    setState({ present: open, scope })
  } else if (open && !present) {
    present = true
    setState({ present: true, scope })
  }

  useEffect(() => {
    if (open || !present) return undefined
    const timer = setTimeout(
      () => setState((current) => ({ ...current, present: false })),
      EXIT_MS
    )
    return () => clearTimeout(timer)
  }, [open, present])

  return present
}

const CARD =
  "absolute inset-0 flex flex-col overflow-hidden rounded-2xl bg-card text-card-foreground"
// Layered shadow with its own hairline, lighter than a border.
const BASE_SHADOW =
  "shadow-[0_24px_64px_-16px_oklch(0_0_0/0.3),0_0_0_1px_oklch(0_0_0/0.06)] dark:shadow-[0_24px_64px_-16px_oklch(0_0_0/0.6),0_0_0_1px_oklch(1_0_0/0.08)]"
// The top card sits a touch higher, and throws a little shade onto the one
// it covers: that is what makes the depth read.
const TOP_SHADOW =
  "shadow-[-14px_0_36px_-18px_oklch(0_0_0/0.3),0_32px_80px_-16px_oklch(0_0_0/0.4),0_0_0_1px_oklch(0_0_0/0.06)] dark:shadow-[-14px_0_36px_-18px_oklch(0_0_0/0.6),0_32px_80px_-16px_oklch(0_0_0/0.7),0_0_0_1px_oklch(1_0_0/0.08)]"

/**
 * The floating sheet: both cards sit in the transparent holder. Covered, the
 * event steps back to the left and dims, and its exposed edge (pointer only:
 * the back button is the keyboard's way) goes back.
 */
export function DesktopDeck({
  deck,
  children,
}: {
  deck: Deck | undefined
  children: ReactNode
}) {
  const present = useDeckPresence(deck)
  const covered = deck?.open ?? false

  return (
    <>
      <div
        className={cn(CARD, BASE_SHADOW, "deck-base")}
        data-covered={covered ? "" : undefined}
      >
        <div
          className="deck-dim relative flex min-h-0 flex-1 flex-col"
          inert={covered}
        >
          {children}
        </div>
        {covered ? (
          <button
            type="button"
            tabIndex={-1}
            aria-hidden
            aria-label="Voltar"
            onClick={deck?.onBack}
            className="absolute inset-y-0 left-0 z-10 w-5 cursor-w-resize outline-none hover:bg-foreground/[0.04]"
          />
        ) : null}
      </div>

      {deck && present ? (
        <section
          aria-labelledby={deck.labelledBy}
          data-open={deck.open ? "" : undefined}
          inert={!deck.open}
          className={cn(CARD, TOP_SHADOW, "deck-top")}
        >
          {deck.card}
        </section>
      ) : null}
    </>
  )
}

/**
 * The phone drawer has no room for a peeking deck: the history is a native
 * push inside it. Its layer slides in over the event, which parallaxes left
 * and dims; the drawer clips both.
 */
export function PhoneDeck({
  deck,
  children,
}: {
  deck: Deck | undefined
  children: ReactNode
}) {
  const present = useDeckPresence(deck)
  const covered = deck?.open ?? false

  return (
    <>
      <div
        className="deck-under flex min-h-0 flex-1 flex-col"
        data-covered={covered ? "" : undefined}
        inert={covered}
      >
        {children}
      </div>

      {deck && present ? (
        <section
          aria-labelledby={deck.labelledBy}
          data-open={deck.open ? "" : undefined}
          inert={!deck.open}
          className="deck-layer absolute inset-0 flex flex-col bg-card text-card-foreground"
        >
          {deck.card}
        </section>
      ) : null}
    </>
  )
}
