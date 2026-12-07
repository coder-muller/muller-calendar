import { useEffect, useRef, useState } from "react"
import type { FormEvent, KeyboardEvent } from "react"
import { IconLock } from "@tabler/icons-react"
import {
  CALENDAR_COLORS,
  CALENDAR_NAME_MAX,
  type CalendarColor,
  type CalendarVisibility,
} from "api/calendar-shared"

import { Button } from "@workspace/ui/components/button"
import { Input } from "@workspace/ui/components/input"
import { Spinner } from "@workspace/ui/components/spinner"

import {
  SegmentedControl,
  type SegmentOption,
} from "@/components/calendar/toolbar/segmented-control"
import { apiErrorMessage } from "@/lib/api"
import { useCreateCalendar } from "@/lib/calendar/mutations"
import { toast } from "@/lib/toast"

import { ColorSwatches } from "./color-swatches"

/** The first pastel no calendar uses yet, so a new one looks different. */
function suggestColor(used: readonly CalendarColor[]): CalendarColor {
  return (
    CALENDAR_COLORS.find((color) => !used.includes(color)) ??
    CALENDAR_COLORS[used.length % CALENDAR_COLORS.length] ??
    "blue"
  )
}

/**
 * The inline form under "Calendários": a name, a colour and who sees it.
 * Enter creates, Escape closes. "Espaço" needs the permission to create
 * shared calendars; without it the option stays, disabled and explained,
 * so people can see the choice exists.
 */
export function CalendarCreateForm({
  usedColors,
  canCreateShared,
  onClose,
}: {
  usedColors: readonly CalendarColor[]
  canCreateShared: boolean
  onClose: () => void
}) {
  const create = useCreateCalendar()
  const inputRef = useRef<HTMLInputElement>(null)
  const [name, setName] = useState("")
  const [color, setColor] = useState(() => suggestColor(usedColors))
  const [visibility, setVisibility] = useState<CalendarVisibility>(
    canCreateShared ? "space" : "private"
  )

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const options: SegmentOption<CalendarVisibility>[] = [
    {
      value: "space",
      label: "Espaço",
      disabled: !canCreateShared,
      hint: "Você não tem permissão para criar calendários do espaço.",
    },
    {
      value: "private",
      label: (
        <>
          <IconLock aria-hidden />
          Só eu
        </>
      ),
    },
  ]

  function submit(event: FormEvent) {
    event.preventDefault()
    const trimmed = name.trim()
    if (!trimmed || create.isPending) return
    create.mutate(
      { name: trimmed, color, visibility },
      {
        onSuccess: onClose,
        onError: (error) =>
          toast.error(
            apiErrorMessage(
              error,
              "Não foi possível criar o calendário. Tente novamente."
            )
          ),
      }
    )
  }

  function onNameKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Escape") return
    // The drawer on a phone would close too.
    event.stopPropagation()
    onClose()
  }

  return (
    <form
      onSubmit={submit}
      aria-label="Novo calendário"
      className="flex flex-col gap-4 rounded-lg border bg-card p-3.5 shadow-xs"
    >
      <Input
        ref={inputRef}
        value={name}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={onNameKeyDown}
        maxLength={CALENDAR_NAME_MAX}
        placeholder="Nome do calendário"
        aria-label="Nome do calendário"
        autoComplete="off"
        enterKeyHint="done"
        className="h-11 rounded-lg"
      />
      <ColorSwatches value={color} onChange={setColor} />
      <div className="flex flex-col">
        <SegmentedControl
          value={visibility}
          options={options}
          onChange={setVisibility}
          aria-label="Quem vê este calendário"
          className="h-11 w-full"
        />
        <p
          key={visibility}
          className="mt-2 animate-quiet-fade px-0.5 text-xs text-pretty text-muted-foreground"
        >
          {visibility === "space"
            ? "Todo mundo no espaço vê este calendário."
            : "Só você vê este calendário e os eventos dele."}
        </p>
      </div>
      <div className="flex justify-end gap-2 pt-1">
        <Button
          type="button"
          variant="ghost"
          onClick={onClose}
          className="h-11 rounded-lg"
        >
          Cancelar
        </Button>
        <Button
          type="submit"
          disabled={name.trim() === "" || create.isPending}
          aria-busy={create.isPending || undefined}
          className="h-11 rounded-lg"
        >
          {create.isPending ? <Spinner aria-hidden /> : null}
          Criar
        </Button>
      </div>
    </form>
  )
}
