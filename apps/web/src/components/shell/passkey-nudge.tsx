import { useEffect, useState } from "react"
import {
  AnimatePresence,
  LazyMotion,
  domAnimation,
  m,
  useReducedMotion,
} from "motion/react"
import { IconX } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"

import { AddPasskeyDialog } from "@/components/account/add-passkey-dialog"
import {
  hasPlatformAuthenticator,
  supportsPasskeys,
  usePasskeys,
} from "@/lib/auth/passkeys"
import { useSessionUser } from "@/lib/auth/use-session-user"
import { EASE_OUT_STRONG } from "@/lib/motion"

const storageKey = (userId: string) =>
  `muller-calendar:passkey-nudge-dismissed:${userId}`

/** Dismissed, or storage is unavailable (then the nudge is not worth the risk). */
function readDismissed(userId: string): boolean {
  try {
    return window.localStorage.getItem(storageKey(userId)) !== null
  } catch {
    return true
  }
}

function writeDismissed(userId: string) {
  try {
    window.localStorage.setItem(storageKey(userId), "1")
  } catch {
    // Only this session remembers it.
  }
}

/**
 * A quiet offer to create the first passkey, for people whose device can
 * make one. It goes away for good when dismissed or when a passkey exists.
 * The dialog lives outside the card, so the card leaving (a passkey now
 * exists) never cuts the flow short.
 */
export function PasskeyNudge() {
  const user = useSessionUser()

  if (!user || !supportsPasskeys()) return null

  return <Nudge key={user.id} userId={user.id} />
}

function Nudge({ userId }: { userId: string }) {
  const reduce = useReducedMotion() ?? false
  const passkeys = usePasskeys()
  const [dismissed, setDismissed] = useState(() => readDismissed(userId))
  const [capable, setCapable] = useState(false)
  const [adding, setAdding] = useState(false)

  useEffect(() => {
    let current = true
    void hasPlatformAuthenticator().then((available) => {
      if (current) setCapable(available)
    })
    return () => {
      current = false
    }
  }, [])

  // Having a passkey ends the offer for good (also if it is removed later).
  const hasPasskey = passkeys.isSuccess && passkeys.data.length > 0
  const [created, setCreated] = useState(false)
  if (hasPasskey && !created) setCreated(true)
  useEffect(() => {
    if (hasPasskey) writeDismissed(userId)
  }, [hasPasskey, userId])

  const visible =
    capable &&
    !dismissed &&
    !created &&
    passkeys.isSuccess &&
    passkeys.data.length === 0

  function dismiss() {
    writeDismissed(userId)
    setDismissed(true)
  }

  if (!capable || dismissed) return null

  return (
    <>
      <LazyMotion features={domAnimation} strict>
        <AnimatePresence>
          {visible ? (
            <m.aside
              key="card"
              aria-label="Passkey"
              initial={{ opacity: 0, y: reduce ? 0 : 6 }}
              animate={{
                opacity: 1,
                y: 0,
                transition: {
                  duration: 0.22,
                  delay: 0.4,
                  ease: EASE_OUT_STRONG,
                },
              }}
              exit={{
                opacity: 0,
                transition: { duration: 0.15, ease: EASE_OUT_STRONG },
              }}
              // Phone: the right side stays clear of the calendar's add button.
              // Desktop: bottom-right, the left is the sidebar's calendar list.
              // Toasts (also bottom-right) draw above the card.
              className="fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-[max(0.75rem,env(safe-area-inset-left))] z-30 w-[min(20rem,calc(100vw-6.5rem))] rounded-xl border bg-card p-4 text-card-foreground shadow-sm md:right-4 md:bottom-4 md:left-auto md:w-80"
            >
              <button
                type="button"
                aria-label="Dispensar"
                onClick={dismiss}
                className="absolute top-1 right-1 flex size-9 touch-manipulation items-center justify-center rounded-lg text-muted-foreground transition-colors duration-150 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 max-sm:size-11 [@media(hover:hover)]:hover:bg-muted [@media(hover:hover)]:hover:text-foreground"
              >
                <IconX aria-hidden className="size-4" />
              </button>
              <p className="pr-8 text-sm font-medium">Entre mais rápido</p>
              <p className="mt-0.5 pr-6 text-[13px] text-pretty text-muted-foreground">
                Use Touch ID, Face ID ou o bloqueio de tela em vez da senha.
              </p>
              <Button
                type="button"
                size="sm"
                className="mt-3 h-8 rounded-lg px-3 max-sm:h-11"
                onClick={() => setAdding(true)}
              >
                Criar passkey
              </Button>
            </m.aside>
          ) : null}
        </AnimatePresence>
      </LazyMotion>
      <AddPasskeyDialog open={adding} onOpenChange={setAdding} />
    </>
  )
}
