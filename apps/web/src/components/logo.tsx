import { useId, type ComponentProps } from "react"

import { cn } from "@workspace/ui/lib/utils"

/**
 * The Müller mark, "Agora": a circle (the day) crossed by the now line, the
 * same line that marks the current time on the calendar grid.
 *
 * It takes the colour of the text around it, so it never reads as a second
 * accent beside the wordmark. The line is cut through a mask, so it stays a
 * true gap whatever sits behind the mark.
 *
 * `interactive` is for the mark inside a button or link: when an ancestor
 * `group/button` is hovered, the now line runs through the whole circle
 * (280ms in, 150ms back). Drawn small there, the line is thickened so it
 * still reads at 18px.
 */
export function LogoMark({
  title,
  interactive = false,
  ...props
}: ComponentProps<"svg"> & { title?: string; interactive?: boolean }) {
  const id = useId()
  const line = interactive
    ? { y: 53, height: 8, rx: 4 }
    : { y: 55, height: 5.5, rx: 2.75 }

  return (
    <svg
      viewBox="18 18 64 64"
      fill="currentColor"
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      {...props}
    >
      {title ? <title>{title}</title> : null}
      <mask
        id={id}
        maskUnits="userSpaceOnUse"
        x="18"
        y="18"
        width="64"
        height="64"
      >
        <rect x="18" y="18" width="64" height="64" fill="#fff" />
        <rect
          x="0"
          width={interactive ? 100 : 64}
          fill="#000"
          {...line}
          className={cn(
            interactive &&
              "origin-left scale-x-[0.64] transition-[scale] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] [transform-box:fill-box] group-hover/button:scale-x-100 group-hover/button:duration-[280ms] motion-reduce:transition-none motion-reduce:group-hover/button:scale-x-[0.64]"
          )}
        />
        {interactive && (
          // Reduced motion: the full line cross-fades in instead of travelling.
          <rect
            x="0"
            width="100"
            fill="#000"
            {...line}
            className="hidden opacity-0 transition-opacity duration-150 ease-out group-hover/button:opacity-100 motion-reduce:block"
          />
        )}
      </mask>
      <circle cx="50" cy="50" r="32" mask={`url(#${id})`} />
    </svg>
  )
}
