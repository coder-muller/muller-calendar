import { useMediaQuery } from "@/hooks/use-media-query"

/**
 * Whether the primary pointer is a finger. Used only where the control itself
 * differs (a native time wheel vs a typeable list); styling uses media queries.
 */
export function useCoarsePointer() {
  return useMediaQuery("(pointer: coarse)")
}
