import { Skeleton } from "@workspace/ui/components/skeleton"
import { Spinner } from "@workspace/ui/components/spinner"

/**
 * Unzipping and measuring: a skeleton the size of what is about to appear
 * (three review rows with their name field, and the footer), so the card
 * barely changes height when the review arrives.
 */
export function ReadingCard({ fileLabel }: { fileLabel: string }) {
  return (
    <>
      <div className="flex items-center gap-3 px-4 py-3.5 sm:px-5">
        <Spinner aria-hidden className="size-4 shrink-0" />
        <div className="min-w-0">
          <h2
            data-focus-target
            tabIndex={-1}
            title={fileLabel}
            className="truncate text-sm font-medium outline-none"
          >
            Lendo <bdi>{fileLabel}</bdi>
          </h2>
        </div>
      </div>
      <ul className="border-t" aria-hidden>
        {[0, 1, 2].map((index) => (
          <li
            key={index}
            className="flex flex-col gap-2 border-t px-4 py-4 first:border-t-0 sm:px-5"
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <div className="flex items-center gap-2.5">
                  <Skeleton className="size-2.5 shrink-0 rounded-full" />
                  <Skeleton className="h-5 w-40 max-w-full" />
                </div>
                <Skeleton className="ml-5 h-5 w-48 max-w-full" />
              </div>
              <Skeleton className="h-11 w-full rounded-lg sm:h-10 sm:w-56" />
            </div>
            <Skeleton className="ml-5 h-11 rounded-lg sm:h-10" />
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-3 border-t bg-muted/30 px-4 py-3.5 sm:px-5">
        <Skeleton className="h-5 w-64 max-w-full" />
        <div className="flex flex-col gap-2 sm:flex-row-reverse sm:justify-start">
          <Skeleton className="h-11 rounded-lg sm:h-10 sm:w-44" />
          <Skeleton className="h-11 rounded-lg sm:h-10 sm:w-48" />
        </div>
      </div>
    </>
  )
}
