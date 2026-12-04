import { Button } from "@workspace/ui/components/button"
import { Skeleton } from "@workspace/ui/components/skeleton"

/** Three lines, as tall as real ones: nothing moves when the history arrives. */
const SKELETON_WIDTHS = ["w-3/4", "w-3/5", "w-4/5"] as const

export function TimelineSkeleton() {
  return (
    <output className="block pt-2">
      <span className="sr-only">Carregando o histórico…</span>
      {SKELETON_WIDTHS.map((width) => (
        <div
          key={width}
          aria-hidden
          className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-3 px-4 pb-5 sm:px-6"
        >
          <Skeleton className="size-6 rounded-full" />
          <div className="flex flex-col gap-1.5 pt-1">
            <Skeleton className={`h-3.5 ${width}`} />
            <Skeleton className="h-3 w-1/3" />
          </div>
        </div>
      ))}
    </output>
  )
}

export function HistoryError({
  onRetry,
  retrying,
}: {
  onRetry: () => void
  retrying: boolean
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-3 px-6 py-12 text-center"
    >
      <p className="text-sm text-pretty text-muted-foreground">
        Não foi possível carregar o histórico.
      </p>
      <Button
        type="button"
        variant="outline"
        disabled={retrying}
        onClick={onRetry}
        className="h-11 rounded-lg px-4"
      >
        Tentar de novo
      </Button>
    </div>
  )
}
