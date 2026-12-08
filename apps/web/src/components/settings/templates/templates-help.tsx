import { useRef, useState, type ReactNode, type RefObject } from "react"
import { IconX } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import {
  Drawer,
  DrawerContent,
  DrawerTitle,
} from "@workspace/ui/components/drawer"
import {
  Popover,
  PopoverContent,
  PopoverTitle,
} from "@workspace/ui/components/popover"
import { useIsMobile } from "@workspace/ui/hooks/use-mobile"
import { cn } from "@workspace/ui/lib/utils"

import { PHONE_DRAWER_BASE } from "@/components/sheet-styles"

import { TemplatesHelpDemo } from "./templates-help-demo"

const TITLE = "Como funcionam os modelos"

// One entrance for the whole card, from the icon it came from: opacity and a
// 4% scale, 160ms in and 100ms out. Nothing staggers inside.
const POPOVER_CLASS = cn(
  "max-h-[min(40rem,var(--available-height))] w-90 max-w-[calc(100vw-1.5rem)] gap-0 overflow-y-auto overscroll-contain rounded-xl p-0 shadow-lg",
  "origin-(--transform-origin) data-open:animate-none data-closed:animate-none",
  "transition-[opacity,scale] duration-160 ease-out-strong",
  "data-starting-style:scale-[0.96] data-starting-style:opacity-0",
  "data-ending-style:scale-[0.98] data-ending-style:opacity-0 data-ending-style:duration-100",
  "motion-reduce:transition-none"
)

const KEY_CAP =
  "inline-flex h-5 min-w-5 items-center justify-center rounded-[5px] border bg-muted/60 px-1 font-sans text-[11px] leading-none font-medium text-muted-foreground"

function Strong({ children }: { children: ReactNode }) {
  return <span className="font-medium text-foreground">{children}</span>
}

const TIPS: { token: ReactNode; text: ReactNode }[] = [
  {
    token: (
      <span className="rounded-[5px] bg-foreground/[0.07] px-1.5 text-xs leading-5 text-foreground/75">
        {"{Campo}"}
      </span>
    ),
    text: (
      <>
        Vira um espaço para preencher. <Strong>Tab</Strong> pula para o próximo,
        e o mesmo campo no título e na descrição é preenchido uma vez só.
      </>
    ),
  },
  {
    token: <span className="text-xs">• Item</span>,
    text: (
      <>
        Linhas com <Strong>•</Strong>, <Strong>-</Strong> ou <Strong>1.</Strong>{" "}
        continuam sozinhas: <Strong>Enter</Strong> cria outro item e, num item
        vazio, sai da lista.
      </>
    ),
  },
  {
    token: <span className="text-xs opacity-40">Vara: ___</span>,
    text: "Campo deixado vazio tira a linha do evento, e o rótulo de uma lista vazia também.",
  },
  {
    token: <kbd className={KEY_CAP}>/</kbd>,
    text: (
      <>
        Para usar, digite <Strong>/</Strong> ou o nome do modelo no título de um
        novo evento. No celular, toque em <Strong>Modelos</Strong>.
      </>
    ),
  },
]

function Tips() {
  return (
    <ul className="flex flex-col divide-y border-t">
      {TIPS.map((tip, index) => (
        // Fixed content, never reordered.
        // oxlint-disable-next-line react/no-array-index-key
        <li key={index} className="grid grid-cols-[4rem_1fr] gap-3 py-2.5">
          <span className="flex min-h-5 items-start pt-px">{tip.token}</span>
          <p className="text-[13px] leading-5 text-pretty text-muted-foreground">
            {tip.text}
          </p>
        </li>
      ))}
    </ul>
  )
}

function HelpCard({
  active,
  title,
  onClose,
}: {
  active: boolean
  title: ReactNode
  onClose: () => void
}) {
  return (
    <div className="flex flex-col gap-3 px-4 pt-3.5 pb-2">
      <div className="flex min-h-7 items-center justify-between gap-2">
        {title}
        <Button
          type="button"
          variant="ghost"
          aria-label="Fechar"
          className="-mr-1.5 size-7 rounded-lg p-0 text-muted-foreground hover:text-foreground pointer-coarse:size-10"
          onClick={onClose}
        >
          <IconX aria-hidden />
        </Button>
      </div>
      <TemplatesHelpDemo active={active} />
      <Tips />
    </div>
  )
}

/**
 * The help card: a popover from the icon on a desktop, a bottom drawer on a
 * phone. Which one is chosen when it opens and kept until it closes, so a
 * rotation cannot swap the container under the person's finger.
 */
export function TemplatesHelp({
  open,
  anchor,
  onOpenChange,
  onClosed,
}: {
  open: boolean
  anchor: RefObject<HTMLElement | null>
  onOpenChange: (open: boolean) => void
  onClosed: () => void
}) {
  const live = useIsMobile()
  const [mobile] = useState(live)
  const popup = useRef<HTMLDivElement>(null)
  const close = () => onOpenChange(false)

  if (mobile) {
    return (
      <Drawer
        open={open}
        onOpenChange={onOpenChange}
        onOpenChangeComplete={(next) => {
          if (!next) onClosed()
        }}
        showSwipeHandle
      >
        <DrawerContent
          finalFocus={anchor}
          className={cn(
            PHONE_DRAWER_BASE,
            "pb-[env(safe-area-inset-bottom,0px)]"
          )}
        >
          <div className="overflow-y-auto overscroll-contain">
            <HelpCard
              active={open}
              onClose={close}
              title={
                <DrawerTitle className="font-display text-base font-semibold">
                  {TITLE}
                </DrawerTitle>
              }
            />
          </div>
        </DrawerContent>
      </Drawer>
    )
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next, details) => {
        // The icon toggles on its own click; a press on it is not "outside".
        if (
          !next &&
          details.reason === "outside-press" &&
          details.event.target instanceof Node &&
          anchor.current?.contains(details.event.target)
        ) {
          details.cancel()
          return
        }
        onOpenChange(next)
      }}
      onOpenChangeComplete={(next) => {
        if (!next) onClosed()
      }}
    >
      <PopoverContent
        ref={popup}
        anchor={anchor}
        side="bottom"
        align="start"
        sideOffset={8}
        collisionPadding={12}
        initialFocus={popup}
        finalFocus={anchor}
        className={POPOVER_CLASS}
      >
        <HelpCard
          active={open}
          onClose={close}
          title={
            <PopoverTitle className="font-display text-base font-semibold">
              {TITLE}
            </PopoverTitle>
          }
        />
      </PopoverContent>
    </Popover>
  )
}
