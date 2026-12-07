import { IconList } from "@tabler/icons-react"
import { useState } from "react"

import { buttonVariants } from "@workspace/ui/components/button"
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@workspace/ui/components/drawer"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@workspace/ui/components/popover"
import { cn } from "@workspace/ui/lib/utils"

import type { LegalSection } from "@/lib/legal/types"

import { SectionNumber } from "./legal-document"
import { useMediaQuery } from "./use-media-query"

const triggerClass = cn(
  buttonVariants({ variant: "ghost" }),
  "min-h-11 gap-1.5 px-2 text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.96] sm:px-2.5 [@media(hover:hover)]:hover:text-foreground [@media(pointer:fine)]:min-h-9"
)

function SectionList({
  sections,
  active,
  onPick,
}: {
  sections: readonly LegalSection[]
  active: string | null
  onPick: (id: string) => void
}) {
  return (
    <nav aria-label="Seções do documento">
      <ol className="flex flex-col gap-0.5">
        {sections.map((section, index) => {
          const current = section.id === active
          return (
            <li key={section.id}>
              <button
                type="button"
                aria-current={current ? "location" : undefined}
                onClick={() => onPick(section.id)}
                className={cn(
                  "flex min-h-11 w-full items-baseline gap-3 rounded-md px-3 py-2.5 text-left text-[15px] leading-snug transition-[background-color,color,scale] duration-150 ease-[var(--ease-out-strong)] outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.98]",
                  current
                    ? "bg-muted font-medium text-foreground"
                    : "text-muted-foreground [@media(hover:hover)]:hover:bg-muted/60 [@media(hover:hover)]:hover:text-foreground"
                )}
              >
                <SectionNumber n={index + 1} className="w-5 shrink-0" />
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  {section.title}
                </span>
              </button>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

/**
 * "Seções": the index of the document being read, with the current section
 * marked. A popover on a precise pointer, a bottom drawer on phones and
 * touch. Picking closes it first and scrolls once it is gone (the drawer is
 * modal and holds the page still while open).
 */
export function LegalSectionsIndex({
  sections,
  active,
  onSelect,
}: {
  sections: readonly LegalSection[]
  active: string | null
  /** Called once the panel is closed. */
  onSelect: (id: string) => void
}) {
  const sheet = useMediaQuery("(max-width: 639px), (pointer: coarse)")
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState<string | null>(null)

  const pick = (id: string) => {
    setPending(id)
    setOpen(false)
  }
  const settle = (isOpen: boolean) => {
    if (isOpen || !pending) return
    onSelect(pending)
    setPending(null)
  }

  const label = (
    <>
      <IconList aria-hidden className="size-4" />
      <span className="max-[420px]:sr-only">Seções</span>
    </>
  )

  if (sheet) {
    return (
      <>
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
          className={triggerClass}
        >
          {label}
        </button>
        <Drawer
          open={open}
          onOpenChange={setOpen}
          onOpenChangeComplete={settle}
          showSwipeHandle
        >
          <DrawerContent className="bg-card data-[swipe-direction=down]:rounded-t-2xl">
            <DrawerHeader className="pt-1 pr-[max(1rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))] text-left">
              <DrawerTitle className="text-base">Seções</DrawerTitle>
              <DrawerDescription className="sr-only">
                Escolha uma seção para ir direto a ela.
              </DrawerDescription>
            </DrawerHeader>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pt-1 pr-[max(0.5rem,env(safe-area-inset-right))] pb-[max(env(safe-area-inset-bottom),1rem)] pl-[max(0.5rem,env(safe-area-inset-left))]">
              <SectionList sections={sections} active={active} onPick={pick} />
            </div>
          </DrawerContent>
        </Drawer>
      </>
    )
  }

  return (
    <Popover open={open} onOpenChange={setOpen} onOpenChangeComplete={settle}>
      <PopoverTrigger className={triggerClass}>{label}</PopoverTrigger>
      <PopoverContent
        side="bottom"
        align="end"
        sideOffset={6}
        collisionPadding={16}
        className="max-h-[min(30rem,calc(100dvh-6rem))] w-[22rem] gap-0 overflow-y-auto overscroll-contain rounded-xl p-1.5"
      >
        <SectionList sections={sections} active={active} onPick={pick} />
      </PopoverContent>
    </Popover>
  )
}
