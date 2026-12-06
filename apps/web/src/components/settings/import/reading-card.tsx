import { Skeleton } from "@workspace/ui/components/skeleton"
import { Spinner } from "@workspace/ui/components/spinner"

/** Unzipping and measuring: a calm skeleton of what is about to appear. */
export function ReadingCard({ fileLabel }: { fileLabel: string }) {
  return (
    <>
      <div className="flex items-center gap-3 px-4 py-4 sm:px-5">
        <Spinner aria-hidden className="size-4" />
        <div className="min-w-0">
          <h2
            data-focus-target
            tabIndex={-1}
            className="truncate text-sm font-medium outline-none"
          >
            Lendo {fileLabel}
          </h2>
          <p className="text-[13px] text-muted-foreground">
            Conferindo calendários e eventos.
          </p>
        </div>
      </div>
      <ul className="border-t" aria-hidden>
        {[0, 1, 2].map((index) => (
          <li
            key={index}
            className="flex items-center gap-3 border-t px-4 py-4 first:border-t-0 sm:px-5"
          >
            <Skeleton className="size-2.5 rounded-full" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-3.5 w-48 max-w-full" />
            </div>
            <Skeleton className="hidden h-10 w-56 rounded-lg sm:block" />
          </li>
        ))}
      </ul>
    </>
  )
}
