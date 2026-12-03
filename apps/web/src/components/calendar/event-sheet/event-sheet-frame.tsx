import {
  createContext,
  useContext,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react"
import { IconX } from "@tabler/icons-react"
import { CALENDAR_COLORS, type CalendarColor } from "api/calendar-shared"

import { Button } from "@workspace/ui/components/button"
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerTitle,
} from "@workspace/ui/components/drawer"
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetTitle,
} from "@workspace/ui/components/sheet"
import { useIsMobile } from "@workspace/ui/hooks/use-mobile"
import { cn } from "@workspace/ui/lib/utils"

import { CALENDAR_COLOR_STYLES } from "@/lib/calendar/colors"

type FrameProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The exit animation is over: the content may be let go. */
  onOpenChangeComplete: (open: boolean) => void
  initialFocus: ComponentProps<typeof SheetContent>["initialFocus"]
  children: ReactNode
}

/**
 * The light veil of the floating sheet. The sheet primitive paints its own
 * 10% veil with a blur; here the grid behind must stay sharp so the ghost
 * block can be watched while the form changes, so the veil is lighter and
 * unblurred. Scoped to this sheet through its `data-event-sheet` marker.
 */
const LIGHT_VEIL = `
body:has([data-event-sheet]) [data-slot="sheet-overlay"] {
  background-color: oklch(0 0 0 / 0.05);
  -webkit-backdrop-filter: none;
  backdrop-filter: none;
}
.dark body:has([data-event-sheet]) [data-slot="sheet-overlay"] {
  background-color: oklch(0 0 0 / 0.2);
}
`

const DESKTOP_SHEET = cn(
  // A floating card, 12px in from the top, right and bottom edges.
  "data-[side=right]:inset-y-3 data-[side=right]:right-3 data-[side=right]:h-auto data-[side=right]:w-[calc(100%-1.5rem)] data-[side=right]:border-0 data-[side=right]:sm:max-w-[42rem]",
  "gap-0 overflow-hidden rounded-2xl bg-card p-0 text-card-foreground",
  // Layered shadow with its own hairline, lighter than a border.
  "shadow-[0_24px_64px_-16px_oklch(0_0_0/0.3),0_0_0_1px_oklch(0_0_0/0.06)] dark:shadow-[0_24px_64px_-16px_oklch(0_0_0/0.6),0_0_0_1px_oklch(1_0_0/0.08)]",
  // In from the right edge, all the way: 260ms in, 200ms out. Under reduced
  // motion `--motion-scale` is 0: no travel, a plain fade instead.
  "duration-[260ms] ease-out-strong data-ending-style:duration-200",
  "data-ending-style:opacity-[var(--motion-scale,1)] data-starting-style:opacity-[var(--motion-scale,1)]",
  "data-[side=right]:data-ending-style:translate-x-[calc((100%+1rem)*var(--motion-scale,1))] data-[side=right]:data-starting-style:translate-x-[calc((100%+1rem)*var(--motion-scale,1))]"
)

const PHONE_DRAWER = cn(
  // Nearly the whole screen, under the status bar and its notch.
  "[--drawer-content-height:calc(100dvh-env(safe-area-inset-top,0px)-0.75rem)] data-[swipe-axis=y]:[--drawer-content-max-height:calc(100dvh-env(safe-area-inset-top,0px)-0.75rem)]",
  "bg-card data-[swipe-direction=down]:rounded-t-2xl"
)

/** The phone/desk decision taken when the sheet opened (see the frame). */
const MobileContext = createContext(false)

/**
 * The container of the event form: a floating sheet on a desk, a bottom
 * drawer (swipe down to dismiss) on a phone. The decision is taken when the
 * sheet opens and kept until it closes: a rotation or a window crossing
 * 768px must not remount the form and drop unsaved edits.
 */
export function EventSheetFrame({
  open,
  onOpenChange,
  onOpenChangeComplete,
  initialFocus,
  children,
}: FrameProps) {
  const live = useIsMobile()
  const [snapshot, setSnapshot] = useState({ open, mobile: live })
  if (snapshot.open !== open) {
    // Re-read only on the open/close edge, never while it stays open.
    setSnapshot({ open, mobile: open ? live : snapshot.mobile })
  }
  const mobile = snapshot.mobile

  if (mobile) {
    return (
      <MobileContext.Provider value>
        <Drawer
          open={open}
          onOpenChange={onOpenChange}
          onOpenChangeComplete={onOpenChangeComplete}
          showSwipeHandle
        >
          <DrawerContent initialFocus={initialFocus} className={PHONE_DRAWER}>
            <div
              data-event-sheet
              className="relative flex min-h-0 flex-1 flex-col"
            >
              {children}
            </div>
          </DrawerContent>
        </Drawer>
      </MobileContext.Provider>
    )
  }

  return (
    <MobileContext.Provider value={false}>
      <Sheet
        open={open}
        onOpenChange={onOpenChange}
        onOpenChangeComplete={onOpenChangeComplete}
      >
        <style>{LIGHT_VEIL}</style>
        <SheetContent
          showCloseButton={false}
          initialFocus={initialFocus}
          data-event-sheet
          className={DESKTOP_SHEET}
        >
          <div className="relative flex min-h-0 flex-1 flex-col">
            {children}
          </div>
        </SheetContent>
      </Sheet>
    </MobileContext.Provider>
  )
}

/** The accessible name of the open panel; a quiet label, not a headline. */
export function FrameTitle({
  className,
  children,
}: {
  className?: string
  children: ReactNode
}) {
  const mobile = useContext(MobileContext)
  const Title = mobile ? DrawerTitle : SheetTitle
  return (
    <Title className={cn("font-sans text-sm font-medium", className)}>
      {children}
    </Title>
  )
}

/** Round close button, pinned top-right by the caller's layout. */
export function FrameClose({ className }: { className?: string }) {
  const mobile = useContext(MobileContext)
  const Close = mobile ? DrawerClose : SheetClose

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

/**
 * A whisper of the calendar's colour behind the header. All eight washes are
 * always there and only opacity moves, so changing the calendar is a true
 * crossfade that can be interrupted by the next choice.
 */
export function HeaderWash({ color }: { color: CalendarColor | null }) {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 [mask-image:linear-gradient(to_bottom,black_30%,transparent)]"
    >
      {CALENDAR_COLORS.map((key) => (
        <div
          key={key}
          className={cn(
            "absolute inset-0 opacity-0 transition-opacity duration-300 ease-out-strong",
            CALENDAR_COLOR_STYLES[key].soft,
            key === color && "opacity-100"
          )}
        />
      ))}
    </div>
  )
}
