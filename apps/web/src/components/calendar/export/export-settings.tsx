import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  type ComponentProps,
  type KeyboardEvent,
  type ReactNode,
} from "react"
import { IconCheck, IconChevronRight } from "@tabler/icons-react"

import { Switch } from "@workspace/ui/components/switch"
import { cn } from "@workspace/ui/lib/utils"

const focusRing =
  "outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"

/** The heading of every block, on the list and on sub-pages alike. */
const blockHeading = "mx-5 text-xs font-medium text-muted-foreground"

type SettingsGroupProps = Omit<ComponentProps<"div">, "children"> & {
  children: ReactNode
  /** A small heading above the group, e.g. "Arquivo". */
  label?: string
}

/** A rounded surface holding rows; the rows are told apart by faint lines. */
export function SettingsGroup({
  children,
  label,
  className,
  ...props
}: SettingsGroupProps) {
  return (
    <div className="flex flex-col gap-2">
      {label ? <p className={blockHeading}>{label}</p> : null}
      <div
        className={cn(
          "mx-4 flex flex-col divide-y divide-border/60 overflow-hidden rounded-xl bg-muted/50",
          className
        )}
        {...props}
      >
        {children}
      </div>
    </div>
  )
}

/** A row that opens a sub-page and shows what is chosen there. */
export function SettingsRow({
  label,
  value,
  onClick,
}: {
  label: string
  value: ReactNode
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "group/row flex h-12 w-full items-center gap-3 px-4 text-left text-sm transition-colors duration-150 hover:bg-muted active:bg-foreground/[0.07]",
        focusRing
      )}
    >
      <span className="shrink-0 font-medium">{label}</span>
      <span className="ml-auto min-w-0 truncate text-muted-foreground">
        {value}
      </span>
      <IconChevronRight
        aria-hidden
        className="size-4 shrink-0 text-muted-foreground transition-transform duration-150 ease-out-strong group-hover/row:translate-x-0.5 motion-reduce:transition-none"
      />
    </button>
  )
}

/** A row with a switch, for a choice that needs no page of its own. */
export function SettingsSwitchRow({
  label,
  checked,
  onCheckedChange,
}: {
  label: string
  checked: boolean
  onCheckedChange: (checked: boolean) => void
}) {
  return (
    <label className="flex h-12 w-full cursor-pointer items-center gap-3 px-4 text-sm font-medium transition-colors duration-150 select-none hover:bg-muted active:bg-foreground/[0.07]">
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <Switch checked={checked} onCheckedChange={onCheckedChange} />
    </label>
  )
}

const ChoicesContext = createContext(false)

/** A group of options; one of them (radios) or any of them (`multiple`). */
export function SettingsChoices({
  label,
  multiple = false,
  heading,
  children,
}: {
  /** Accessible name of the group. */
  label: string
  /** Checkboxes instead of radios. */
  multiple?: boolean
  /** A visible heading above the group. */
  heading?: string
  children: ReactNode
}) {
  const groupRef = useRef<HTMLDivElement>(null)

  // Roving tabindex: only the selected radio (else the first enabled one) is
  // a tab stop. Runs every render so it follows the selection.
  useLayoutEffect(() => {
    if (multiple) return
    const radios = Array.from(
      groupRef.current?.querySelectorAll<HTMLButtonElement>(
        '[role="radio"]:not(:disabled)'
      ) ?? []
    )
    const stop =
      radios.find((radio) => radio.getAttribute("aria-checked") === "true") ??
      radios[0]
    for (const radio of radios) radio.tabIndex = radio === stop ? 0 : -1
  })

  // Arrows move between radios and select, like a native radio group.
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (multiple) return

    const step =
      event.key === "ArrowDown" || event.key === "ArrowRight"
        ? 1
        : event.key === "ArrowUp" || event.key === "ArrowLeft"
          ? -1
          : 0
    if (!step) return

    const radios = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>(
        '[role="radio"]:not(:disabled)'
      )
    )
    const current = radios.findIndex((radio) => radio === event.target)
    if (current === -1) return

    event.preventDefault()
    const next = radios[(current + step + radios.length) % radios.length]
    next?.focus()
    next?.click()
  }

  return (
    <ChoicesContext.Provider value={multiple}>
      <SettingsGroup
        ref={groupRef}
        label={heading}
        role={multiple ? "group" : "radiogroup"}
        aria-label={label}
        onKeyDown={onKeyDown}
      >
        {children}
      </SettingsGroup>
    </ChoicesContext.Provider>
  )
}

/** One option; the check fades and scales in when it is chosen. */
export function SettingsChoice({
  selected,
  onSelect,
  label,
  hint,
  leading,
  locked,
}: {
  selected: boolean
  onSelect: () => void
  label: string
  hint?: string
  /** A marker before the label, e.g. a calendar's dot. */
  leading?: ReactNode
  /** The last one chosen: stays on, and says so. Not `disabled`, so it keeps focus. */
  locked?: boolean
}) {
  const multiple = useContext(ChoicesContext)

  return (
    <button
      type="button"
      role={multiple ? "checkbox" : "radio"}
      aria-checked={selected}
      aria-disabled={locked || undefined}
      onClick={() => {
        if (!locked) onSelect()
      }}
      className={cn(
        "flex min-h-12 w-full items-center gap-3 px-4 py-2 text-left transition-colors duration-150 hover:bg-muted active:bg-foreground/[0.07] aria-disabled:cursor-default aria-disabled:hover:bg-transparent aria-disabled:active:bg-transparent",

        focusRing
      )}
    >
      {leading}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-sm font-medium">{label}</span>
        {hint ? (
          <span className="text-xs text-pretty text-muted-foreground">
            {hint}
          </span>
        ) : null}
      </span>
      {locked ? (
        <span className="shrink-0 text-xs text-muted-foreground">
          Pelo menos um
        </span>
      ) : null}
      <IconCheck
        aria-hidden
        stroke={2.5}
        data-selected={selected || undefined}
        className="size-4 shrink-0 scale-75 text-foreground opacity-0 transition-[scale,opacity] duration-150 ease-out-strong motion-reduce:scale-100 data-selected:scale-100 data-selected:opacity-100"
      />
    </button>
  )
}

/** A sub-page that holds several groups, with room between them. */
export function SettingsSection({
  title,
  description,
  children,
}: {
  title?: string
  description?: string
  children: ReactNode
}) {
  if (!title && !description) {
    return <section className="flex flex-col gap-6">{children}</section>
  }

  return (
    <section className="flex flex-col gap-2">
      {title ? <h3 className={blockHeading}>{title}</h3> : null}
      {description ? (
        <p className="mx-5 text-xs text-pretty text-muted-foreground">
          {description}
        </p>
      ) : null}
      {children}
    </section>
  )
}

const quietAction =
  "relative rounded-md px-1.5 py-1 text-xs font-medium text-muted-foreground transition-colors duration-150 after:absolute after:-inset-1.5 pointer-coarse:after:-inset-3 hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none active:bg-foreground/[0.07] aria-disabled:opacity-50 aria-disabled:hover:bg-transparent aria-disabled:hover:text-muted-foreground"

/** A quiet text button, e.g. for a sub-page header. */
function SettingsTextButton({
  children,
  onClick,
  disabled,
}: {
  children: ReactNode
  onClick: () => void
  /** Looks off and ignores the click, but stays in the tab order. */
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      aria-disabled={disabled || undefined}
      onClick={() => {
        if (!disabled) onClick()
      }}
      className={quietAction}
    >
      {children}
    </button>
  )
}

/** "3 de 5 calendários" with shortcuts to pick the usual sets in one tap. */
export function SelectionHeader({
  summary,
  actions,
}: {
  summary: string
  actions: { label: string; onClick: () => void; disabled?: boolean }[]
}) {
  return (
    <div className="mx-4 flex items-center justify-between gap-2">
      <p className="mx-1 min-w-0 truncate text-xs text-muted-foreground tabular-nums">
        {summary}
      </p>
      <div className="flex shrink-0 items-center gap-0.5">
        {actions.map((action) => (
          <SettingsTextButton
            key={action.label}
            onClick={action.onClick}
            disabled={action.disabled}
          >
            {action.label}
          </SettingsTextButton>
        ))}
      </div>
    </div>
  )
}

/**
 * Shows or hides a block without it popping: the height and the opacity
 * ease together (rows 0fr to 1fr), and the gap above it goes too. Hidden, it
 * is `inert`: out of the tab order and the accessibility tree. Reduced
 * motion: instant.
 */
export function SettingsCollapse({
  open,
  children,
}: {
  open: boolean
  children: ReactNode
}) {
  return (
    <div
      inert={!open}
      className={cn(
        "grid transition-[grid-template-rows,opacity,margin] duration-200 ease-(--ease-drawer) motion-reduce:transition-none",
        open
          ? "mt-0 grid-rows-[1fr] opacity-100"
          : "-mt-6 grid-rows-[0fr] opacity-0"
      )}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  )
}
