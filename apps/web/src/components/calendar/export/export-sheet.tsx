import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from "react"
import { IconArrowLeft, IconX } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from "@workspace/ui/components/drawer"
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@workspace/ui/components/sheet"
import { useIsMobile } from "@workspace/ui/hooks/use-mobile"
import { cn } from "@workspace/ui/lib/utils"

import { SWIPE_IGNORE } from "@/components/calendar/event-sheet/swipe-ignore"

export type ExportSheetPage = {
  title: string
  content: ReactNode
}

type CloseDetails = { reason: string; cancel: () => void }

/**
 * Both panes sit on top of each other and trade places with plain CSS
 * transitions, so a quick back-and-forth retargets from where it is. The one
 * entering takes 300ms, the one leaving 200ms; reduced motion only fades.
 */
const PANE =
  "absolute inset-0 flex flex-col transition-[translate,opacity] duration-300 ease-(--ease-drawer) motion-reduce:translate-x-0 motion-reduce:duration-150"

const SCROLL_BODY =
  "min-h-0 flex-1 overflow-y-auto overscroll-contain py-2 [scrollbar-width:thin]"

const ROUND_BUTTON =
  "size-9 rounded-full text-muted-foreground hover:text-foreground pointer-coarse:size-11"

/**
 * The sheet primitive's own veil blurs what is behind it; here the calendar
 * stays sharp under a light veil that follows the sheet's timing.
 */
const LIGHT_VEIL =
  "supports-backdrop-filter:backdrop-blur-none duration-300 ease-(--ease-drawer) data-ending-style:duration-200"

/**
 * Same family as the event sheet's cards: 12px in from the edges (more at
 * the right where a notch is), 18px radius.
 */
const DESKTOP_SHEET = cn(
  "[--sheet-inset:max(0.75rem,env(safe-area-inset-right))]",
  "data-[side=right]:inset-y-3 data-[side=right]:right-(--sheet-inset) data-[side=right]:h-auto data-[side=right]:w-[calc(100%-0.75rem-var(--sheet-inset))] data-[side=right]:border-0 data-[side=right]:sm:max-w-104",
  "gap-0 overflow-hidden rounded-2xl bg-card p-0 text-card-foreground",
  "shadow-[0_24px_64px_-16px_oklch(0_0_0/0.3),0_0_0_1px_oklch(0_0_0/0.06)] dark:shadow-[0_24px_64px_-16px_oklch(0_0_0/0.6),0_0_0_1px_oklch(1_0_0/0.08)]",
  // In from the right edge, all the way: 300ms in, 200ms out. Under reduced
  // motion `--motion-scale` is 0: no travel, a plain fade instead.
  "duration-300 ease-(--ease-drawer) data-ending-style:duration-200",
  "data-ending-style:opacity-[var(--motion-scale,1)] data-starting-style:opacity-[var(--motion-scale,1)]",
  "data-[side=right]:data-ending-style:translate-x-[calc((100%+var(--sheet-inset)+0.75rem)*var(--motion-scale,1))] data-[side=right]:data-starting-style:translate-x-[calc((100%+var(--sheet-inset)+0.75rem)*var(--motion-scale,1))]"
)

const PHONE_DRAWER = cn(
  "[--drawer-content-height:88dvh] data-[swipe-axis=y]:[--drawer-content-max-height:88dvh]",
  "bg-card data-[swipe-direction=down]:rounded-t-2xl"
)

function CloseButton({ mobile }: { mobile: boolean }) {
  const button = (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label="Fechar"
      className={cn("absolute top-4 right-4 z-10", ROUND_BUTTON)}
    />
  )

  return mobile ? (
    <DrawerClose render={button}>
      <IconX aria-hidden />
    </DrawerClose>
  ) : (
    <SheetClose render={button}>
      <IconX aria-hidden />
    </SheetClose>
  )
}

function BackButton({
  onClick,
  label,
  ref,
}: {
  onClick: () => void
  /** Where it goes back to, for a screen reader. */
  label: string
  ref: Ref<HTMLButtonElement>
}) {
  return (
    <Button
      ref={ref}
      type="button"
      variant="ghost"
      size="icon"
      aria-label={`Voltar para ${label}`}
      onClick={onClick}
      className={ROUND_BUTTON}
    >
      <IconArrowLeft aria-hidden />
    </Button>
  )
}

/**
 * The export panel's frame: a floating sheet on a desktop, a bottom drawer on
 * a phone. A row on the main list opens a sub-page that slides in over it;
 * Escape on a sub-page goes back, on the list it closes. The footer belongs
 * to the list and is hidden under a sub-page.
 */
export function ExportSheet({
  open,
  onOpenChange,
  onClosed,
  title,
  description,
  page,
  onPageChange,
  pages,
  children,
  footer,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The exit animation is over: reset to the main list now. */
  onClosed: () => void
  title: string
  description: string
  /** The open sub-page's key in `pages`, or `null` for the main list. */
  page: string | null
  onPageChange: (page: string | null) => void
  pages: Record<string, ExportSheetPage>
  /** The main list. */
  children: ReactNode
  /** Pinned under the main list; hidden on sub-pages. */
  footer: ReactNode
}) {
  // Phone or desk is decided when the panel opens and kept until it closes: a
  // rotation must not remount the panel and drop what is being chosen.
  const live = useIsMobile()
  const [snapshot, setSnapshot] = useState({ open, mobile: live })
  if (snapshot.open !== open) {
    setSnapshot({ open, mobile: open ? live : snapshot.mobile })
  }
  const mobile = snapshot.mobile

  // The last sub-page stays rendered while it slides out.
  const [lastPage, setLastPage] = useState(page)
  if (page !== null && page !== lastPage) setLastPage(page)

  const subPage = pages[page ?? lastPage ?? ""]
  const onSub = page !== null

  // Focus follows the visible pane: into "Voltar" on opening a sub-page, and
  // back to the row that opened it on returning.
  const backRef = useRef<HTMLButtonElement>(null)
  const subTitleId = useId()
  const openerRef = useRef<Element | null>(null)
  const wasOnSub = useRef(onSub)

  useLayoutEffect(() => {
    if (wasOnSub.current === onSub) return
    wasOnSub.current = onSub
    if (!open) return

    if (onSub) {
      backRef.current?.focus({ preventScroll: true })
    } else if (openerRef.current instanceof HTMLElement) {
      if (openerRef.current.isConnected) {
        openerRef.current.focus({ preventScroll: true })
      }
    }
  }, [onSub, open])

  function handleOpenChange(next: boolean, details?: CloseDetails) {
    if (!next && onSub && details?.reason === "escape-key") {
      details.cancel()
      onPageChange(null)
      return
    }
    onOpenChange(next)
  }

  // Opening lands on the format (the first choice, and what the arrow keys
  // then change), not on the corner "Fechar".
  const panesRef = useRef<HTMLDivElement>(null)
  const initialFocus = () =>
    panesRef.current?.querySelector<HTMLElement>(
      'fieldset input[type="radio"]:checked'
    ) ?? true

  const Title = mobile ? DrawerTitle : SheetTitle
  const Description = mobile ? DrawerDescription : SheetDescription

  const panes = (
    <div ref={panesRef} className="relative min-h-0 flex-1 overflow-hidden">
      <div
        inert={onSub}
        onFocusCapture={(event) => {
          openerRef.current = event.target
        }}
        // Safari never focuses a button on click: remember the one pressed.
        onClickCapture={(event) => {
          if (!(event.target instanceof Element)) return
          const button = event.target.closest("button")
          if (button) openerRef.current = button
        }}
        className={cn(PANE, onSub && "-translate-x-1/4 opacity-0 duration-200")}
      >
        <header className="flex shrink-0 flex-col gap-1 py-5 pr-16 pl-6">
          <Title className="text-lg leading-tight font-semibold tracking-tight text-foreground">
            {title}
          </Title>
          <Description className="text-sm text-pretty text-muted-foreground">
            {description}
          </Description>
        </header>
        <div
          className={cn(SCROLL_BODY, "flex flex-col gap-6")}
          {...SWIPE_IGNORE}
        >
          {children}
        </div>
        {footer}
      </div>

      <section
        inert={!onSub}
        aria-hidden={!onSub}
        aria-labelledby={subTitleId}
        className={cn(
          PANE,
          "translate-x-full",
          onSub && "translate-x-0",
          !onSub && "opacity-0 duration-200",
          // Reduced motion: no travel, so the pane must start invisible.
          "motion-reduce:translate-x-0"
        )}
      >
        <header className="flex shrink-0 items-center gap-2 pt-4 pr-16 pb-5 pl-3">
          <BackButton
            ref={backRef}
            label={title}
            onClick={() => onPageChange(null)}
          />
          <h2
            id={subTitleId}
            className="min-w-0 truncate text-base font-semibold tracking-tight"
          >
            {subPage?.title}
          </h2>
        </header>
        <div
          className={cn(
            SCROLL_BODY,
            "pb-[max(0.5rem,env(safe-area-inset-bottom))]"
          )}
          {...SWIPE_IGNORE}
        >
          {subPage?.content}
        </div>
      </section>
    </div>
  )

  if (mobile) {
    return (
      <Drawer
        open={open}
        onOpenChange={handleOpenChange}
        onOpenChangeComplete={(next) => {
          if (!next) onClosed()
        }}
        showSwipeHandle
      >
        <DrawerContent className={PHONE_DRAWER} initialFocus={initialFocus}>
          <CloseButton mobile />
          {panes}
        </DrawerContent>
      </Drawer>
    )
  }

  return (
    <Sheet
      open={open}
      onOpenChange={handleOpenChange}
      onOpenChangeComplete={(next) => {
        if (!next) onClosed()
      }}
    >
      <SheetContent
        showCloseButton={false}
        overlayClassName={LIGHT_VEIL}
        className={DESKTOP_SHEET}
        initialFocus={initialFocus}
      >
        <CloseButton mobile={false} />
        {panes}
      </SheetContent>
    </Sheet>
  )
}
