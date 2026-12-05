/** The platform's command key, for the shortcut hints. */
export const IS_MAC =
  typeof navigator !== "undefined" &&
  /mac|iphone|ipad/i.test(
    (navigator as Navigator & { userAgentData?: { platform?: string } })
      .userAgentData?.platform ?? navigator.platform
  )

/** "⌘" on a Mac, "Ctrl " elsewhere. */
export const MOD = IS_MAC ? "⌘" : "Ctrl "
