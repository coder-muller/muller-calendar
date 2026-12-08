import type { ComponentProps } from "react"

import { Textarea } from "@workspace/ui/components/textarea"
import { cn } from "@workspace/ui/lib/utils"

import {
  useTemplateFieldControl,
  type TemplateFieldControl,
} from "./template-field-control"
import { TemplateFieldMirror } from "./template-field-mirror"

/**
 * The event form's title input and description textarea, able to paint the
 * spots of an applied template (see `@/lib/templates/fields`). Without
 * `value` they are the plain fields, pixel for pixel, and without `ranges`
 * no mirror is rendered. With spots the real element keeps the caret,
 * selection, IME and history, its own text turns transparent, and a mirror
 * behind it (same font, padding, wrapping, scroll) paints the text with the
 * highlights. The mirror is `aria-hidden`; the field keeps the real text.
 *
 * Typography and box are fixed here so the mirror can match them: pass
 * `className` for anything that does not change text metrics.
 */

const TITLE_TYPE =
  "font-display text-[22px] leading-tight font-medium tracking-tight sm:text-2xl"

/** The text hides behind the mirror; caret and selection stay visible. */
const SEE_THROUGH =
  "text-transparent caret-foreground selection:bg-foreground/20 selection:text-transparent"

type ControlProps<E extends HTMLElement> = TemplateFieldControl &
  Omit<ComponentProps<"input">, "ref" | "value" | "defaultValue" | "type"> & {
    ref?: React.Ref<E>
  }

export function TemplateFieldInput({
  ref,
  value,
  ranges,
  onEdit,
  onEdge,
  onListKey,
  fieldRef,
  className,
  onChange,
  onKeyDown,
  onClick,
  onScroll,
  onCompositionStart,
  onCompositionEnd,
  ...props
}: ControlProps<HTMLInputElement>) {
  const { setRef, mirrorRef, active, handlers } =
    useTemplateFieldControl<HTMLInputElement>(
      { value, ranges, onEdit, onEdge, onListKey, fieldRef, ref },
      "x",
      {
        onChange,
        onKeyDown,
        onClick,
        onScroll,
        onCompositionStart,
        onCompositionEnd,
      }
    )
  return (
    <div className="relative">
      <input
        {...props}
        {...handlers}
        ref={setRef}
        type="text"
        className={cn(
          "w-full min-w-0 bg-transparent font-display text-[22px]! leading-tight font-medium tracking-tight outline-none placeholder:text-muted-foreground/60 sm:text-2xl!",
          active && SEE_THROUGH,
          className
        )}
      />
      {active && value !== undefined ? (
        <div
          aria-hidden
          className={cn(
            "pointer-events-none absolute inset-0 overflow-hidden whitespace-pre text-foreground",
            TITLE_TYPE
          )}
        >
          <div ref={mirrorRef} className="min-w-full">
            <TemplateFieldMirror text={value} ranges={ranges ?? []} />
          </div>
        </div>
      ) : null}
    </div>
  )
}

export function TemplateFieldTextarea({
  ref,
  value,
  ranges,
  dimmedLines,
  onEdit,
  onEdge,
  onListKey,
  fieldRef,
  className,
  onChange,
  onKeyDown,
  onClick,
  onScroll,
  onCompositionStart,
  onCompositionEnd,
  ...props
}: Omit<ComponentProps<"textarea">, "ref" | "value" | "defaultValue"> &
  TemplateFieldControl & {
    ref?: React.Ref<HTMLTextAreaElement>
    /** Start offsets, in `value`, of the lines painted faint. */
    dimmedLines?: ReadonlySet<number>
  }) {
  const { setRef, mirrorRef, active, handlers } =
    useTemplateFieldControl<HTMLTextAreaElement>(
      { value, ranges, onEdit, onEdge, onListKey, fieldRef, ref },
      "y",
      {
        onChange,
        onKeyDown,
        onClick,
        onScroll,
        onCompositionStart,
        onCompositionEnd,
      }
    )
  return (
    <div className="relative">
      <Textarea
        {...props}
        {...handlers}
        ref={setRef}
        className={cn(
          "max-h-64 min-h-[4.5rem] rounded-lg px-3 py-2.5",
          // The mirror has no scrollbar: neither may the field, or the lines
          // would wrap differently.
          active &&
            cn(
              SEE_THROUGH,
              "[scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            ),
          className
        )}
      />
      {active && value !== undefined ? (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 overflow-hidden rounded-lg border border-transparent px-3 py-2.5 text-base break-words whitespace-pre-wrap text-foreground md:text-sm"
        >
          <div ref={mirrorRef}>
            <TemplateFieldMirror
              text={value}
              ranges={ranges ?? []}
              dimmedLines={dimmedLines}
            />
          </div>
        </div>
      ) : null}
    </div>
  )
}
