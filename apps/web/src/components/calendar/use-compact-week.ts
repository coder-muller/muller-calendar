import { useIsMobile } from "@workspace/ui/hooks/use-mobile"

/**
 * On a phone (< 768px) the week view is a 3-day view starting at the anchor:
 * seven columns of 45px cannot hold a title. The URL does not change (still
 * `view=week`); this is the one place that decides, so the grid, the fetch
 * window, the toolbar, the stepping and the mini month always agree.
 */
export function useCompactWeek(): boolean {
  return useIsMobile()
}
