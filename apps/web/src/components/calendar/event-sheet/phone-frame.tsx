import type { ComponentProps, ReactNode } from "react"

import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerTitle,
} from "@workspace/ui/components/drawer"
import type { SheetContent } from "@workspace/ui/components/sheet"
import { cn } from "@workspace/ui/lib/utils"

import { PhonePartsContext } from "@/components/calendar/event-sheet/phone-parts"
import {
  PhoneDeck,
  type Deck,
} from "@/components/calendar/event-sheet/event-sheet-deck"

const PHONE_DRAWER = cn(
  // Nearly the whole screen, under the status bar and its notch.
  "[--drawer-content-height:calc(100dvh-env(safe-area-inset-top,0px)-0.75rem)] data-[swipe-axis=y]:[--drawer-content-max-height:calc(100dvh-env(safe-area-inset-top,0px)-0.75rem)]",
  "bg-card data-[swipe-direction=down]:rounded-t-2xl",
  // A drawer opened over the sheet (the templates list) only dims it: no
  // stack scale, peek, shrink or fade of the sheet behind.
  "[--peek:0px] [--stack-step:0] data-nested-drawer-open:brightness-100 data-[swipe-axis=y]:data-nested-drawer-open:h-(--drawer-content-height) [&>[data-slot=drawer-content]]:opacity-100!"
)

const PARTS = { Title: DrawerTitle, Close: DrawerClose }

/**
 * The phone's container of the event form: a bottom drawer (swipe down to
 * dismiss). Its own chunk, loaded only where `EventSheetFrame` chose a phone:
 * the drawer's swipe machinery is heavy and a desk never opens it.
 */
export function PhoneFrame({
  open,
  onOpenChange,
  onOpenChangeComplete,
  initialFocus,
  deck,
  children,
}: {
  open: boolean
  onOpenChange: ComponentProps<typeof Drawer>["onOpenChange"]
  onOpenChangeComplete: (open: boolean) => void
  initialFocus: ComponentProps<typeof SheetContent>["initialFocus"]
  deck?: Deck
  children: ReactNode
}) {
  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      onOpenChangeComplete={onOpenChangeComplete}
      showSwipeHandle
    >
      <DrawerContent initialFocus={initialFocus} className={PHONE_DRAWER}>
        <div
          data-event-sheet
          className="relative flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <PhonePartsContext.Provider value={PARTS}>
            <PhoneDeck deck={deck}>{children}</PhoneDeck>
          </PhonePartsContext.Provider>
        </div>
      </DrawerContent>
    </Drawer>
  )
}
