import { useContext, type ReactNode } from "react"
import { IconX } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import { SheetClose, SheetTitle } from "@workspace/ui/components/sheet"
import { cn } from "@workspace/ui/lib/utils"

import { PhonePartsContext } from "@/components/calendar/event-sheet/phone-parts"

/**
 * The frame's title and close button, apart from the frame itself: they pick
 * the drawer's or the sheet's primitive. The drawer's come from the phone
 * frame (its own chunk) through a context, so these do not import the drawer.
 */

/** The accessible name of the open panel; a quiet label, not a headline. */
export function FrameTitle({
  className,
  children,
}: {
  className?: string
  children: ReactNode
}) {
  const phone = useContext(PhonePartsContext)
  const Title = phone ? phone.Title : SheetTitle
  return (
    <Title className={cn("font-sans text-sm font-medium", className)}>
      {children}
    </Title>
  )
}

/** Round close button, pinned top-right by the caller's layout. */
export function FrameClose({ className }: { className?: string }) {
  const phone = useContext(PhonePartsContext)
  const Close = phone ? phone.Close : SheetClose

  return (
    <Close
      render={
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Fechar"
          className={cn(
            "size-9 rounded-full text-muted-foreground hover:text-foreground pointer-coarse:size-11",
            className
          )}
        />
      }
    >
      <IconX aria-hidden />
    </Close>
  )
}
