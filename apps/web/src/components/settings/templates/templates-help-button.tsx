import { Suspense, useRef, useState } from "react"
import { IconInfoCircle } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import { cn } from "@workspace/ui/lib/utils"

import {
  LazyTemplatesHelp,
  preloadTemplatesHelp,
  whenTemplatesHelpReady,
} from "./templates-help-lazy"

/**
 * The "i" that opens the templates help: a popover on a desktop, a drawer on
 * a phone. The card itself is a lazy chunk; only this icon is in the page.
 * `small` is for the label row of the editor.
 */
export function TemplatesHelpButton({ small }: { small?: boolean }) {
  const button = useRef<HTMLButtonElement>(null)
  // `mounted` outlives `open`, so the card's exit still plays.
  const [mounted, setMounted] = useState(false)
  const [open, setOpen] = useState(false)

  function toggle() {
    if (open) {
      setOpen(false)
      return
    }
    whenTemplatesHelpReady(() => {
      setMounted(true)
      setOpen(true)
    })
  }

  return (
    <>
      <Button
        ref={button}
        type="button"
        variant="ghost"
        aria-label="Como funcionam os modelos"
        aria-haspopup="dialog"
        aria-expanded={open}
        className={cn(
          "shrink-0 rounded-lg p-0 text-muted-foreground hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground pointer-coarse:size-10 [&_svg:not([class*='size-'])]:size-4",
          small ? "size-6 pointer-coarse:-my-1.5" : "size-7"
        )}
        onClick={toggle}
        onPointerEnter={preloadTemplatesHelp}
        onFocus={preloadTemplatesHelp}
      >
        <IconInfoCircle aria-hidden />
      </Button>
      {mounted ? (
        <Suspense fallback={null}>
          <LazyTemplatesHelp
            open={open}
            anchor={button}
            onOpenChange={setOpen}
            onClosed={() => setMounted(false)}
          />
        </Suspense>
      ) : null}
    </>
  )
}
