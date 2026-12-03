type NavigatorWithPlatform = Navigator & {
  userAgentData?: { platform?: string }
}

function detectMac() {
  if (typeof navigator === "undefined") return false
  const platform =
    (navigator as NavigatorWithPlatform).userAgentData?.platform ??
    navigator.platform
  return /mac|iphone|ipad/i.test(platform)
}

const IS_MAC = detectMac()

/** For `aria-keyshortcuts` on the button the shortcut submits. */
export const SUBMIT_SHORTCUT = IS_MAC ? "Meta+Enter" : "Control+Enter"

const KEYS = IS_MAC ? ["⌘", "↵"] : ["Ctrl", "↵"]

/**
 * The submit shortcut as two key caps, tinted for the ink button. Decorative
 * (the button carries `aria-keyshortcuts`) and hidden where there is no
 * keyboard to press it on.
 */
export function KbdHint() {
  return (
    <span
      aria-hidden
      className="ml-2 inline-flex items-center gap-0.5 max-md:hidden pointer-coarse:hidden"
    >
      {KEYS.map((key) => (
        <kbd
          key={key}
          className="inline-flex h-5 min-w-5 items-center justify-center rounded-[5px] bg-primary-foreground/15 px-1 font-sans text-[11px] leading-none font-medium text-primary-foreground/80 shadow-[inset_0_-1px_0_oklch(0_0_0/0.25)]"
        >
          {key}
        </kbd>
      ))}
    </span>
  )
}
