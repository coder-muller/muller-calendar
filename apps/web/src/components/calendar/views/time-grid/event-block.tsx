import {
  memo,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react"
import { useDraggable } from "@dnd-kit/core"
import { animate, m, useMotionValue, type MotionStyle } from "motion/react"

import { cn } from "@workspace/ui/lib/utils"

import { calendarColorStyle } from "@/lib/calendar/colors"
import { formatTime } from "@/lib/calendar/dates"
import type { TimedPlacement } from "@/lib/calendar/layout"
import type { VisibleEvent } from "@/lib/calendar/types"

import { cardPadding, EventCardBody, placementBox } from "./event-card"
import { minutesToCss } from "./geometry"
import { RESIZE_SPRING, springOr } from "./springs"
import { useEventKeys } from "../use-event-keys"

export const RESIZE_PREFIX = "resize:"

/** Where the block is in a move: the dashed placeholder, or hidden under the landing card. */
type DragPhase = "active" | "landing"

type BlockProps = {
  placement: TimedPlacement<VisibleEvent>
  compact: boolean
  /** The event whose card or sheet is open. */
  active: boolean
  dragPhase: DragPhase | null
  /** Pixel height while this block's bottom edge is being dragged. */
  resizeHeight: number | null
  reduce: boolean
  /** Opens the peek card, anchored to the block. */
  onOpen: (event: VisibleEvent, anchor: HTMLElement) => void
}

/**
 * The block's bottom edge: a draggable of its own (`resize:<id>`). Nested in
 * the block, it claims the press first, so the block's own move drag never
 * starts from it. Not focusable: the keyboard moves the block instead.
 */
function ResizeHandle({ eventId }: { eventId: string }) {
  const { setNodeRef, listeners } = useDraggable({
    id: `${RESIZE_PREFIX}${eventId}`,
  })

  return (
    <span
      ref={setNodeRef}
      aria-hidden
      className="group/handle absolute inset-x-0 bottom-0 z-10 flex h-1.5 cursor-ns-resize items-end justify-center pointer-coarse:h-3"
      {...listeners}
    >
      <span className="mb-px h-0.5 w-5 rounded-full bg-foreground/30 opacity-0 transition-opacity duration-150 group-hover/handle:opacity-100 pointer-coarse:opacity-60" />
    </span>
  )
}

type Dnd = ReturnType<typeof useDraggable>

/** The button itself; `dnd` is present for editable events only. */
function BlockButton({
  placement,
  compact,
  active,
  dragPhase,
  resizeHeight,
  reduce,
  onOpen,
  children,
  dnd,
}: BlockProps & { children: ReactNode; dnd?: Dnd }) {
  const { item: event, top, height } = placement
  const style = calendarColorStyle(event.calendar.color)
  const box = placementBox(placement)
  const title = event.title.trim() || "Sem título"

  const elementRef = useRef<HTMLButtonElement | null>(null)
  const setNodeRef = dnd?.setNodeRef
  const setRef = useCallback(
    (element: HTMLButtonElement | null) => {
      elementRef.current = element
      setNodeRef?.(element)
    },
    [setNodeRef]
  )

  // While the bottom edge is dragged, the height follows a spring that
  // starts from the block's current height and keeps its velocity from one
  // 15 minute step to the next.
  const springHeight = useMotionValue(0)
  const resizing = resizeHeight !== null
  const [springing, setSpringing] = useState(false)
  if (resizing !== springing) {
    setSpringing(resizing)
  }
  const wasResizing = useRef(false)
  useLayoutEffect(() => {
    const element = elementRef.current
    if (resizeHeight === null || !element) {
      wasResizing.current = false
      return undefined
    }
    if (!wasResizing.current) {
      wasResizing.current = true
      springHeight.jump(element.offsetHeight)
    }
    const controls = animate(
      springHeight,
      resizeHeight,
      springOr(reduce, RESIZE_SPRING)
    )
    return () => controls.stop()
  }, [resizeHeight, reduce, springHeight])

  const blockStyle: MotionStyle & Record<`--${string}`, number> = {
    "--z": placement.column + 1,
    top: `calc(${minutesToCss(top)} + 1px)`,
    height: springing ? springHeight : `calc(${minutesToCss(height)} - 2px)`,
    left: `calc(${box.left * 100}% + 1px)`,
    width: `calc(${box.width * 100}% - 2px)`,
  }
  // dnd-kit's attributes and handlers: plain DOM props, typed loosely.
  const dndProps: Record<string, unknown> = {
    ...dnd?.attributes,
    ...dnd?.listeners,
  }
  // E and Delete join dnd-kit's key handler instead of replacing it.
  const onKeyDown = useEventKeys(event, dnd?.listeners?.onKeyDown)

  return (
    <m.button
      ref={setRef}
      type="button"
      data-event-id={event.id}
      data-event-key={event.id}
      data-active={active || undefined}
      data-dragging={dnd?.isDragging || undefined}
      aria-label={`${title}, ${formatTime(event.start)} a ${formatTime(event.end)}, ${event.calendar.name}${event.series ? ", repete" : ""}`}
      aria-haspopup="dialog"
      data-event-peek-anchor=""
      onClick={(e) => onOpen(event, e.currentTarget)}
      className={cn(
        "group absolute z-(--z) flex flex-col overflow-hidden rounded-md border-l-[3px] bg-card px-1.5 text-left outline-none select-none [-webkit-touch-callout:none]",
        // No opacity here: the landing hand-off from the lifted card to the
        // block must be a cut, a fade there reads as a flash.
        "transition-[transform,box-shadow] duration-150 ease-[var(--ease-out-strong)]",
        // Right after a drop (`data-reflow` on the grid) the blocks the
        // dropped one left or joined glide to their new columns with it;
        // a block whose height a spring drives stays out of it.
        !springing &&
          "[[data-reflow]_&]:transition-[left,width,top,height,transform,box-shadow] [[data-reflow]_&]:duration-300",
        "hover:z-20 hover:shadow-md focus-visible:z-20 focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.98] data-active:z-20",
        cardPadding(height, compact, placement.narrow),
        style.accent,
        placement.continuesBefore && "rounded-t-none",
        placement.continuesAfter && "rounded-b-none",
        active
          ? cn("shadow-md ring-2", style.ring)
          : box.cascade && "ring-1 ring-card",
        dragPhase === "active" &&
          "border-transparent bg-transparent shadow-none outline-1 -outline-offset-1 outline-foreground/30 outline-dashed hover:shadow-none active:scale-100 [&>*]:opacity-0",
        dragPhase === "landing" && "opacity-0"
      )}
      style={blockStyle}
      {...dndProps}
      onKeyDown={onKeyDown}
    >
      {children}
    </m.button>
  )
}

/**
 * Editable events register as draggables. `useDraggable` re-renders its
 * caller on every pointer move of a drag, so the (memoized) card content is
 * passed in as children: React skips it, and the move costs one button per
 * block rather than one card.
 */
function DraggableBlock(props: BlockProps & { children: ReactNode }) {
  const { item: event } = props.placement
  const data = useMemo(
    () => ({ title: event.title.trim() || "Sem título" }),
    [event.title]
  )
  const dnd = useDraggable({
    id: event.id,
    data,
    attributes: { roleDescription: "evento arrastável" },
  })

  return (
    <BlockButton {...props} dnd={dnd}>
      {props.children}
      {!props.placement.continuesAfter && <ResizeHandle eventId={event.id} />}
    </BlockButton>
  )
}

export const EventBlock = memo(function EventBlock(props: BlockProps) {
  const { item: event, height, columns, narrow } = props.placement
  const { compact } = props
  const content = useMemo(
    () => (
      <EventCardBody
        event={event}
        minutes={height}
        columns={columns}
        compact={compact}
        narrow={narrow}
      />
    ),
    [event, height, columns, compact, narrow]
  )

  // The tail of an event that crossed midnight is a segment, not the event:
  // moving or resizing from it would measure from the wrong day, so it only
  // opens (the segment that holds the start is the one to drag).
  return event.canEdit && !props.placement.continuesBefore ? (
    <DraggableBlock {...props}>{content}</DraggableBlock>
  ) : (
    <BlockButton {...props}>{content}</BlockButton>
  )
})
