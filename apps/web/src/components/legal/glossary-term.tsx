import type { ReactNode } from "react"

import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from "@workspace/ui/components/popover"

import { LEGAL_GLOSSARY, type GlossaryKey } from "@/lib/legal/glossary"

/**
 * A technical word with its plain-language meaning one tap away. The trigger
 * is an inline button, so the text keeps wrapping and nothing shifts; the
 * dotted underline is the only hint.
 *
 * The trigger stays selectable text (copying a paragraph keeps its terms) and,
 * on touch, grows an invisible 44px-tall hit area around the word.
 *
 * The popover scales from the trigger (0.97 -> 1, 150ms, set through the
 * animation variables of the shared popover) and closes with a quick fade.
 */
export function GlossaryTerm({
  termKey,
  children,
}: {
  termKey: GlossaryKey
  children: ReactNode
}) {
  const entry = LEGAL_GLOSSARY[termKey]
  return (
    <Popover>
      <PopoverTrigger
        type="button"
        className="relative inline cursor-help rounded-xs text-inherit underline decoration-foreground/40 decoration-dotted decoration-1 underline-offset-[3px] transition-[text-decoration-color] duration-150 ease-[var(--ease-out-strong)] outline-none select-text focus-visible:ring-2 focus-visible:ring-ring active:decoration-foreground data-popup-open:decoration-foreground [@media(hover:hover)]:hover:decoration-foreground [@media(pointer:coarse)]:after:absolute [@media(pointer:coarse)]:after:-inset-x-1 [@media(pointer:coarse)]:after:-inset-y-2.5"
      >
        {children}
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="center"
        sideOffset={6}
        collisionPadding={{ top: 80, right: 16, bottom: 16, left: 16 }}
        className="w-auto max-w-[min(18rem,calc(100vw-2rem))] gap-1.5 p-3.5 text-[15px] leading-relaxed duration-150 data-open:[--tw-enter-scale:0.97]! data-closed:duration-100 data-closed:[--tw-exit-scale:0.97]!"
      >
        <PopoverTitle className="font-medium text-foreground">
          {entry.term}
        </PopoverTitle>
        <PopoverDescription className="text-pretty text-foreground/80">
          {entry.definition}
        </PopoverDescription>
      </PopoverContent>
    </Popover>
  )
}
