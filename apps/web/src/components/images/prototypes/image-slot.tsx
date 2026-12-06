import { useState } from "react"
import { AnimatePresence, m, useReducedMotion } from "motion/react"
import { IconCamera, IconX } from "@tabler/icons-react"

import { Spinner } from "@workspace/ui/components/spinner"
import { cn } from "@workspace/ui/lib/utils"

import { EASE_OUT_STRONG } from "@/lib/motion"
import { monogram } from "@/lib/spaces/logo"

import { SHAPE_RADIUS, type CropShape } from "./kinds"

const RING_GAP = 4
const RING_STROKE = 2

/**
 * A thin ring just outside the image, tracking the real upload. It only
 * eases between updates; once everything is sent and the server finalizes,
 * it holds full and breathes.
 */
function ProgressRing({
  size,
  shape,
  active,
  progress,
}: {
  size: number
  shape: CropShape
  active: boolean
  progress: number
}) {
  const outer = size + RING_GAP * 2
  const half = RING_STROKE / 2
  const finalizing = active && progress >= 100
  const common = {
    fill: "none",
    strokeWidth: RING_STROKE,
    pathLength: 100,
  } as const

  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${outer} ${outer}`}
      data-active={active}
      className="pointer-events-none absolute opacity-0 transition-opacity duration-200 ease-out data-[active=true]:opacity-100 motion-reduce:duration-100"
      style={{
        inset: -RING_GAP,
        width: outer,
        height: outer,
        transform: shape === "circle" ? "rotate(-90deg)" : undefined,
      }}
    >
      {shape === "circle" ? (
        <>
          <circle
            cx={outer / 2}
            cy={outer / 2}
            r={outer / 2 - half}
            className="stroke-border"
            {...common}
          />
          <circle
            cx={outer / 2}
            cy={outer / 2}
            r={outer / 2 - half}
            strokeLinecap="round"
            strokeDasharray={100}
            strokeDashoffset={100 - progress}
            className={cn(
              "stroke-foreground transition-[stroke-dashoffset] duration-200 ease-out motion-reduce:transition-none",
              finalizing && "animate-pulse motion-reduce:animate-none"
            )}
            {...common}
          />
        </>
      ) : (
        <>
          <rect
            x={half}
            y={half}
            width={outer - RING_STROKE}
            height={outer - RING_STROKE}
            rx={size * 0.22 + RING_GAP - half}
            className="stroke-border"
            {...common}
          />
          <rect
            x={half}
            y={half}
            width={outer - RING_STROKE}
            height={outer - RING_STROKE}
            rx={size * 0.22 + RING_GAP - half}
            strokeLinecap="round"
            strokeDasharray={100}
            strokeDashoffset={100 - progress}
            className={cn(
              "stroke-foreground transition-[stroke-dashoffset] duration-200 ease-out motion-reduce:transition-none",
              finalizing && "animate-pulse motion-reduce:animate-none"
            )}
            {...common}
          />
        </>
      )}
    </svg>
  )
}

/**
 * The image of a field: a photo or a logo at a fixed size (so nothing moves
 * when it loads), with the monogram underneath as the fallback. A new image
 * fades in over the old one. While it uploads, a ring tracks the progress and
 * the image becomes the way to cancel.
 */
export function ImageSlot({
  name,
  src,
  shape,
  size,
  uploading = false,
  progress = 0,
  loading = false,
  dropActive = false,
  onCancelUpload,
  cancelLabel,
  className,
  children,
}: {
  name: string
  src: string | null
  shape: CropShape
  size: number
  uploading?: boolean
  progress?: number
  loading?: boolean
  dropActive?: boolean
  onCancelUpload?: () => void
  cancelLabel?: string
  className?: string
  /** Rendered over the image: a badge, a trigger. */
  children?: React.ReactNode
}) {
  const reduce = useReducedMotion() ?? false
  const [failed, setFailed] = useState<string | null>(null)
  // A sent image can no longer be stopped; only the bytes in flight can.
  const cancellable = uploading && progress < 100 && onCancelUpload

  return (
    <div
      className={cn(
        "relative shrink-0 transition-[scale,box-shadow] duration-150 ease-out",
        SHAPE_RADIUS[shape],
        dropActive &&
          "shadow-[0_0_0_3px_var(--card),0_0_0_5px_color-mix(in_oklch,var(--foreground)_35%,transparent)] motion-safe:scale-105",
        className
      )}
      style={{ width: size, height: size }}
    >
      <div
        className={cn(
          "relative size-full overflow-hidden bg-muted",
          SHAPE_RADIUS[shape]
        )}
      >
        <span
          aria-hidden
          className="absolute inset-0 grid place-items-center font-medium tracking-tight text-muted-foreground"
          style={{ fontSize: size * 0.34 }}
        >
          {monogram(name)}
        </span>
        <AnimatePresence initial={false}>
          {src && failed !== src ? (
            <m.img
              key={src}
              src={src}
              alt=""
              draggable={false}
              referrerPolicy="no-referrer"
              onError={() => setFailed(src)}
              className="absolute inset-0 size-full object-cover"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{
                duration: reduce ? 0.12 : 0.22,
                ease: EASE_OUT_STRONG,
              }}
            />
          ) : null}
        </AnimatePresence>
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-black/10 ring-inset dark:ring-white/10"
        />
        <span
          aria-hidden
          data-active={uploading || loading}
          className="pointer-events-none absolute inset-0 grid place-items-center bg-black/35 text-white opacity-0 transition-opacity duration-150 ease-out data-[active=true]:opacity-100"
        >
          {loading && !uploading ? <Spinner aria-hidden /> : null}
          {cancellable ? <IconX aria-hidden className="size-4" /> : null}
        </span>
      </div>
      <ProgressRing
        size={size}
        shape={shape}
        active={uploading}
        progress={progress}
      />
      {cancellable ? (
        <button
          type="button"
          aria-label={cancelLabel ?? "Cancelar envio"}
          data-focus-return=""
          onClick={onCancelUpload}
          className={cn(
            "absolute -inset-1 cursor-pointer outline-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-3 focus-visible:ring-ring/50",
            SHAPE_RADIUS[shape]
          )}
        />
      ) : null}
      {children}
    </div>
  )
}

/**
 * What a pointer sees over an editable image: a camera on a dim veil. Hover
 * only; on touch the image just takes the tap.
 */
export function EditOverlay({ shape }: { shape: CropShape }) {
  return (
    <span
      aria-hidden
      className={cn(
        "pointer-events-none absolute inset-0 grid place-items-center bg-black/40 text-white opacity-0 transition-opacity duration-150 ease-out group-focus-visible/edit:opacity-100 [@media(hover:hover)]:group-hover/edit:opacity-100",
        SHAPE_RADIUS[shape]
      )}
    >
      <IconCamera className="size-5" />
    </span>
  )
}
