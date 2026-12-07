import { IconCalendarDown, IconFileX } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import { cn } from "@workspace/ui/lib/utils"

import { HowTo, KeyHint } from "@/components/settings/import/small-parts"
import type { Failure } from "@/components/settings/import/types"

/**
 * The empty card: the whole drop area is one button (so a keyboard or a
 * screen reader reaches it like any other), with the how-to under it.
 */
export function DropzoneCard({
  dragging,
  onPick,
}: {
  dragging: boolean
  onPick: () => void
}) {
  return (
    <>
      <div className="p-3">
        <button
          type="button"
          data-focus-target
          onClick={onPick}
          aria-keyshortcuts="I"
          aria-label="Escolher arquivo do Google Agenda"
          className={cn(
            "flex min-h-64 w-full flex-col items-center justify-center gap-5 rounded-lg border border-dashed px-6 py-10 text-center transition-[background-color,border-color,transform] duration-150 ease-out outline-none hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.995]",
            dragging && "border-foreground/40 bg-muted/60"
          )}
        >
          <span className="grid size-12 place-items-center rounded-xl bg-muted text-muted-foreground">
            <IconCalendarDown aria-hidden className="size-6" />
          </span>
          <span className="flex flex-col gap-1">
            {/* Both lines share one cell: the taller one sets the height. */}
            <span className="grid text-base font-medium text-balance">
              <span
                aria-hidden={dragging}
                className={cn(
                  "col-start-1 row-start-1",
                  dragging && "invisible"
                )}
              >
                Solte o arquivo do Google Agenda
              </span>
              <span
                aria-hidden={!dragging}
                className={cn(
                  "col-start-1 row-start-1",
                  !dragging && "invisible"
                )}
              >
                Solte para importar
              </span>
            </span>
            <span className="text-sm text-muted-foreground">
              O .zip da exportação ou os arquivos .ics.
            </span>
          </span>
          <span
            aria-hidden
            className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground sm:h-10"
          >
            Escolher arquivo
            <KeyHint onPrimary>I</KeyHint>
          </span>
        </button>
      </div>
      <div className="border-t px-4 py-5 sm:px-5">
        <h2 className="sr-only">Como exportar do Google Agenda</h2>
        <HowTo />
      </div>
    </>
  )
}

/** A file that could not be used: why, and the same way to try another. */
export function FailureCard({
  failure,
  dragging,
  onPick,
  onRetry,
}: {
  failure: Failure
  dragging: boolean
  onPick: () => void
  /** Reads the same files again (when the server could not be reached). */
  onRetry?: () => void
}) {
  return (
    <>
      <div className="p-3">
        <div
          className={cn(
            "flex min-h-56 flex-col items-center justify-center gap-5 rounded-lg border border-dashed border-destructive/30 px-6 py-10 text-center transition-colors duration-150",
            dragging && "border-foreground/40 bg-muted/60"
          )}
        >
          <span className="grid size-12 place-items-center rounded-xl bg-destructive/10 text-destructive">
            <IconFileX aria-hidden className="size-6" />
          </span>
          <div className="flex max-w-sm flex-col gap-1">
            <h2
              data-focus-target
              tabIndex={-1}
              className="text-base font-medium text-balance outline-none"
            >
              {failure.title}
            </h2>
            <p className="text-sm text-pretty [overflow-wrap:anywhere] text-muted-foreground">
              {failure.body}
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            {onRetry ? (
              <Button size="lg" onClick={onRetry} className="h-11 px-4 sm:h-10">
                Tentar de novo
              </Button>
            ) : null}
            <Button
              size="lg"
              variant={onRetry ? "ghost" : "default"}
              onClick={onPick}
              aria-keyshortcuts="I"
              className="h-11 px-4 sm:h-10"
            >
              Escolher outro arquivo
              <KeyHint onPrimary={!onRetry}>I</KeyHint>
            </Button>
          </div>
        </div>
      </div>
      <div className="border-t px-4 py-5 sm:px-5">
        <HowTo />
      </div>
    </>
  )
}
