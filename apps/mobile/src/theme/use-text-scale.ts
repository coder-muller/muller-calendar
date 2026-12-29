import { useWindowDimensions } from "react-native"

/** Dynamic Type past this would no longer fit a phone's calendar grid. */
export const MAX_TEXT_SCALE = 1.6

/**
 * How much bigger text is than the design's, for the few fixed sizes that hold
 * text (a time column, a row of letters). Never below 1: small text needs no
 * smaller boxes.
 */
export function useTextScale() {
  return Math.min(Math.max(useWindowDimensions().fontScale, 1), MAX_TEXT_SCALE)
}
