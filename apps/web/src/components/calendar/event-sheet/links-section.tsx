import { useEffect, useId, useRef, useState, type ReactNode } from "react"
import { IconLink, IconPlus, IconVideo, IconX } from "@tabler/icons-react"
import { MAXIMUM_EVENT_LINKS } from "api/calendar-shared"

import { Button } from "@workspace/ui/components/button"
import { Input } from "@workspace/ui/components/input"
import { cn } from "@workspace/ui/lib/utils"

import { FormRow } from "@/components/calendar/event-sheet/form-row"
import { parseLink } from "@/components/calendar/event-sheet/link-input"
import { SWIPE_IGNORE } from "@/components/calendar/event-sheet/swipe-ignore"
import { describeLink, isHttpUrl } from "@/lib/calendar/links"

/** A saved link: what it is (Meet, Zoom, a host) and a way to remove it. */
/** An anchor for http(s) links only; anything else stored is inert text. */
function LinkBody({
  url,
  className,
  children,
}: {
  url: string
  className: string
  children: ReactNode
}) {
  if (!isHttpUrl(url)) return <span className={className}>{children}</span>
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
    >
      {children}
    </a>
  )
}

function LinkItem({ url, onRemove }: { url: string; onRemove: () => void }) {
  const link = describeLink(url)
  const isCall = link.kind !== "link"
  const Icon = isCall ? IconVideo : IconLink

  return (
    <li className="flex animate-quiet-fade items-center gap-3 rounded-lg border bg-card py-1.5 pr-1.5 pl-2.5">
      <span
        aria-hidden
        className="flex size-7 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground"
      >
        <Icon className="size-4" />
      </span>
      <LinkBody
        url={url}
        className="min-w-0 flex-1 rounded-sm text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <span className="block truncate font-medium">{link.label}</span>
        {isCall ? (
          <span className="block truncate text-xs text-muted-foreground">
            {link.host}
          </span>
        ) : null}
      </LinkBody>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={`Remover link ${link.label}`}
        className="size-9 text-muted-foreground pointer-coarse:size-11"
        onClick={onRemove}
      >
        <IconX aria-hidden />
      </Button>
    </li>
  )
}

/**
 * Links of the event (Meet, Zoom, any page), up to five. "Adicionar link"
 * opens one URL field; Enter adds it and keeps the field open for the next.
 */
export function LinksSection({
  links,
  onChange,
}: {
  links: readonly string[]
  onChange: (links: string[]) => void
}) {
  const inputId = useId()
  const errorId = `${inputId}-error`
  const [adding, setAdding] = useState(false)
  const [text, setText] = useState("")
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const full = links.length >= MAXIMUM_EVENT_LINKS

  // The field appears because it was asked for: it takes focus itself.
  useEffect(() => {
    if (adding) inputRef.current?.focus()
  }, [adding])

  function add() {
    const result = parseLink(text, links)
    if (!result.ok) {
      setError(result.error)
      return
    }
    onChange([...links, result.url])
    setText("")
    setError(null)
    // At the limit there is nothing left to add: fold the field away.
    if (links.length + 1 >= MAXIMUM_EVENT_LINKS) setAdding(false)
  }

  function stopAdding() {
    setAdding(false)
    setText("")
    setError(null)
  }

  return (
    <FormRow icon={<IconLink aria-hidden className="size-5" />}>
      <div className="flex flex-col gap-2">
        {links.length > 0 ? (
          <ul className="flex flex-col gap-1.5" aria-label="Links do evento">
            {links.map((url) => (
              <LinkItem
                key={url}
                url={url}
                onRemove={() => onChange(links.filter((item) => item !== url))}
              />
            ))}
          </ul>
        ) : null}

        {adding && !full ? (
          <div className="flex animate-quiet-fade flex-col gap-1.5">
            <div className="flex items-start gap-2" {...SWIPE_IGNORE}>
              <Input
                id={inputId}
                type="url"
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                autoComplete="off"
                spellCheck={false}
                enterKeyHint="done"
                ref={inputRef}
                aria-label="Endereço do link"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? errorId : undefined}
                placeholder="https://meet.google.com/abc-defg-hij"
                value={text}
                className="h-11 min-w-0 flex-1 rounded-lg px-3"
                onChange={(event) => {
                  setText(event.target.value)
                  if (error) setError(null)
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    // Adds the link; it must not submit the whole event.
                    event.preventDefault()
                    add()
                  } else if (event.key === "Escape") {
                    event.preventDefault()
                    event.stopPropagation()
                    stopAdding()
                  }
                }}
              />
              <Button
                type="button"
                variant="secondary"
                size="lg"
                className="h-11 rounded-lg px-3.5"
                onClick={add}
              >
                Adicionar
              </Button>
            </div>
            <p
              id={errorId}
              role="alert"
              className={cn(
                "text-xs text-destructive",
                error ? "animate-message-in" : "hidden"
              )}
            >
              {error}
            </p>
          </div>
        ) : null}

        {!adding && !full ? (
          <Button
            type="button"
            variant="ghost"
            size="lg"
            className="-ml-2 h-11 w-fit justify-start gap-2 rounded-lg px-2 text-muted-foreground hover:text-foreground"
            onClick={() => setAdding(true)}
          >
            <IconPlus aria-hidden className="size-4" />
            Adicionar link
          </Button>
        ) : null}
      </div>
    </FormRow>
  )
}
