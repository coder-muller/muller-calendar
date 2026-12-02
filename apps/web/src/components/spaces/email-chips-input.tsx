import {
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type KeyboardEvent,
  type Ref,
} from "react"
import { MAX_INVITE_EMAILS } from "api/spaces-shared"
import {
  AnimatePresence,
  LazyMotion,
  domAnimation,
  m,
  useReducedMotion,
} from "motion/react"
import { IconX } from "@tabler/icons-react"

import { cn } from "@workspace/ui/lib/utils"

import { EASE_OUT_STRONG } from "@/lib/motion"
import { isValidEmail } from "@/lib/spaces/schemas"

/** Whitespace, comma and semicolon all end an address; none can be in one. */
const SEPARATORS = /[\s,;]+/

/** `Ana <ana@x.com>` pasted from a mail client leaves `<ana@x.com>`. */
function clean(token: string) {
  return token.replace(/^[<"']+|[>"']+$/g, "").toLowerCase()
}

type Props = {
  id: string
  /** Every chip, valid or not: the form's schema decides what may be sent. */
  value: string[]
  onChange: (emails: string[]) => void
  onBlur?: () => void
  max?: number
  disabled?: boolean
  invalid?: boolean
  placeholder?: string
  "aria-describedby"?: string
  /** The text input, so a form can focus it (react-hook-form's `field.ref`). */
  ref?: Ref<HTMLInputElement>
}

/**
 * Several e-mails in one field. Typing or pasting (comma, space, semicolon
 * or newline separated) turns each address into a chip; Enter, Tab or a
 * separator commits what is typed, Backspace on an empty field takes the last
 * chip back into the field to edit it. Duplicates are ignored, an address
 * that is not an e-mail stays as a red chip so it can be fixed or removed,
 * and at `max` nothing more is added.
 *
 * Chips are list items with a remove button each; additions, removals and
 * ignored entries are announced in a polite live region. Chips scale and
 * fade in and out in 140ms (opacity only for reduced motion), together.
 */
export function EmailChipsInput({
  id,
  value,
  onChange,
  onBlur,
  max = MAX_INVITE_EMAILS,
  disabled,
  invalid,
  placeholder = "nome@exemplo.com",
  "aria-describedby": describedBy,
  ref,
}: Props) {
  const reduce = useReducedMotion() ?? false
  const [draft, setDraft] = useState("")
  const [announcement, setAnnouncement] = useState("")
  const full = value.length >= max

  /** Adds the tokens that are new; returns what the live region should say. */
  function add(tokens: string[]) {
    const seen = new Set(value)
    const fresh: string[] = []
    let duplicates = 0
    let overflow = 0

    for (const token of tokens.map(clean).filter(Boolean)) {
      if (seen.has(token)) {
        duplicates += 1
      } else if (value.length + fresh.length >= max) {
        overflow += 1
      } else {
        seen.add(token)
        fresh.push(token)
      }
    }

    if (fresh.length > 0) onChange([...value, ...fresh])

    const parts: string[] = []
    if (fresh.length === 1) parts.push(`${fresh[0]} adicionado.`)
    if (fresh.length > 1) parts.push(`${fresh.length} e-mails adicionados.`)
    if (duplicates > 0) parts.push("E-mail repetido ignorado.")
    if (overflow > 0) parts.push(`Limite de ${max} e-mails atingido.`)
    setAnnouncement(parts.join(" "))
  }

  /** Commits the text as chips; `flush` also takes the last, unfinished one. */
  function ingest(raw: string, flush: boolean) {
    const parts = raw.split(SEPARATORS)
    const tail = flush ? "" : (parts.pop() ?? "")

    add(parts)
    setDraft(tail)
  }

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    ingest(event.target.value, false)
  }

  function handlePaste(event: ClipboardEvent<HTMLInputElement>) {
    const text = event.clipboardData.getData("text")
    if (!SEPARATORS.test(text.trim())) return

    // A list: take all of it at once instead of letting the browser flatten it.
    event.preventDefault()
    ingest(`${draft}${text}`, true)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" && draft.trim()) {
      // Commit the chip, not the form.
      event.preventDefault()
      ingest(draft, true)
      return
    }

    if (event.key === "Tab" && draft.trim()) {
      // Commit and let focus move on.
      ingest(draft, true)
      return
    }

    if (event.key === "Backspace" && draft === "" && value.length > 0) {
      event.preventDefault()
      const last = value.at(-1) ?? ""
      onChange(value.slice(0, -1))
      setDraft(last)
      setAnnouncement(`${last} voltou para edição.`)
    }
  }

  function handleBlur() {
    if (draft.trim()) ingest(draft, true)
    onBlur?.()
  }

  function remove(email: string) {
    onChange(value.filter((item) => item !== email))
    setAnnouncement(`${email} removido.`)
  }

  const enter = reduce ? { opacity: 0 } : { opacity: 0, scale: 0.92 }

  return (
    <LazyMotion features={domAnimation} strict>
      {/* The whole box focuses the input, as a text field does. */}
      <div
        role="presentation"
        onPointerDown={(event) => {
          if (event.target === event.currentTarget) {
            event.preventDefault()
            document.getElementById(id)?.focus()
          }
        }}
        data-invalid={invalid ? true : undefined}
        className={cn(
          "w-full rounded-lg border border-input bg-transparent px-2 py-1.5 shadow-xs transition-[color,box-shadow] focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 data-[invalid=true]:border-destructive data-[invalid=true]:ring-3 data-[invalid=true]:ring-destructive/20 dark:bg-input/30",
          disabled && "pointer-events-none opacity-50"
        )}
      >
        <ul
          aria-label="E-mails adicionados"
          className="relative flex min-h-8 flex-wrap items-center gap-1.5"
        >
          <AnimatePresence initial={false} mode="popLayout">
            {value.map((email) => {
              const valid = isValidEmail(email)

              return (
                <m.li
                  key={email}
                  initial={enter}
                  animate={{
                    opacity: 1,
                    scale: 1,
                    transition: { duration: 0.14, ease: EASE_OUT_STRONG },
                  }}
                  exit={{
                    ...enter,
                    transition: { duration: 0.12, ease: EASE_OUT_STRONG },
                  }}
                  data-invalid={valid ? undefined : true}
                  className={cn(
                    "flex max-w-full min-w-0 items-center gap-0.5 rounded-md border bg-muted py-0.5 pr-0.5 pl-2 text-sm",
                    !valid &&
                      "border-destructive/40 bg-destructive/10 text-destructive"
                  )}
                >
                  <span className="truncate">{email}</span>
                  {valid ? null : (
                    <span className="sr-only">, e-mail inválido</span>
                  )}
                  <button
                    type="button"
                    aria-label={`Remover ${email}`}
                    disabled={disabled}
                    onClick={() => remove(email)}
                    className="relative inline-flex size-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground transition-colors outline-none after:absolute after:-inset-2 hover:bg-foreground/10 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
                  >
                    <IconX aria-hidden className="size-3.5" />
                  </button>
                </m.li>
              )
            })}
          </AnimatePresence>
          <li className="min-w-32 flex-1">
            <input
              id={id}
              ref={ref}
              type="text"
              inputMode="email"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="done"
              value={draft}
              disabled={disabled}
              placeholder={value.length === 0 ? placeholder : undefined}
              aria-invalid={invalid || undefined}
              aria-describedby={describedBy}
              onChange={handleChange}
              onPaste={handlePaste}
              onKeyDown={handleKeyDown}
              onBlur={handleBlur}
              className="h-8 w-full min-w-0 bg-transparent px-1 text-base outline-none placeholder:text-muted-foreground md:text-sm"
            />
          </li>
        </ul>
      </div>
      {full ? (
        <p className="mt-1.5 text-xs text-muted-foreground">
          Limite de {max} e-mails por convite.
        </p>
      ) : null}
      <output className="sr-only">{announcement}</output>
    </LazyMotion>
  )
}
