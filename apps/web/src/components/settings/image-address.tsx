import { useState } from "react"
import { IconCheck, IconLink } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@workspace/ui/components/popover"
import { Spinner } from "@workspace/ui/components/spinner"

import { imageUrlSchema } from "@/lib/spaces/schemas"

/** Pasting an image address: a small popover beside the image, saved on check. */
export function ImageAddress({
  value,
  onSave,
  triggerLabel,
  saveLabel,
  inputId,
}: {
  value: string
  onSave: (next: string) => Promise<void>
  triggerLabel: string
  saveLabel: string
  inputId: string
}) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(value)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  async function save() {
    const parsed = imageUrlSchema.safeParse(draft)
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Endereço inválido")
      return
    }
    setPending(true)
    try {
      await onSave(parsed.data ?? "")
      setOpen(false)
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "Não foi possível salvar."
      )
    } finally {
      setPending(false)
    }
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) {
          setDraft(value)
          setError(null)
        }
      }}
    >
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={triggerLabel}
            className="rounded-lg text-muted-foreground hover:text-foreground max-sm:size-11"
          />
        }
      >
        <IconLink aria-hidden className="size-4" />
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={8} className="w-80 gap-2 p-3">
        <label htmlFor={inputId} className="text-xs text-muted-foreground">
          Endereço da imagem
        </label>
        <form
          noValidate
          className="flex items-center gap-1.5"
          onSubmit={(event) => {
            event.preventDefault()
            void save()
          }}
        >
          <input
            id={inputId}
            type="url"
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
            enterKeyHint="done"
            placeholder="https://"
            value={draft}
            autoComplete="off"
            aria-invalid={error ? true : undefined}
            onChange={(event) => {
              setDraft(event.target.value)
              if (error) setError(null)
            }}
            className="h-9 min-w-0 flex-1 rounded-lg bg-muted px-2.5 text-sm outline-none aria-invalid:ring-2 aria-invalid:ring-destructive/30 max-sm:text-base"
          />
          <Button
            type="submit"
            size="icon-sm"
            aria-label={saveLabel}
            disabled={pending}
            className="shrink-0 rounded-lg"
          >
            {pending ? (
              <Spinner aria-hidden />
            ) : (
              <IconCheck aria-hidden className="size-4" />
            )}
          </Button>
        </form>
        {error ? (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        ) : null}
      </PopoverContent>
    </Popover>
  )
}
