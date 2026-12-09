/* oxlint-disable -- throwaway prototype: removed once a variant is chosen */
import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type KeyboardEvent,
} from "react"
import { IconSearch } from "@tabler/icons-react"
import { LazyMotion, domAnimation, useReducedMotion } from "motion/react"

import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@workspace/ui/components/input-group"
import { cn } from "@workspace/ui/lib/utils"

import { UserRow } from "@/components/admin/user-row"
import { LogoMark } from "@/components/logo"
import { HeaderSlash } from "@/components/shell/app-header"
import { MemberAvatar } from "@/components/spaces/member-avatar"
import { PageContainer } from "@/components/spaces/page-container"
import { PageHeader } from "@/components/spaces/page-header"
import { rowVariants } from "@/components/settings/members/row-motion"
import { toast } from "@/lib/toast"

import { makeUsers, type DataSet, type PeriodKey } from "./data"
import {
  formatCompact,
  formatNumber,
  useSimulatedFeed,
  type VariantProps,
} from "./activity/shared"

export type Tab = "accounts" | "activity"
export type CountPlace = "tab" | "field"

export function AdminProto({
  set,
  tab,
  onTab,
  period,
  onPeriod,
  live,
  showKinds,
  countPlace,
  Activity,
}: {
  set: DataSet
  tab: Tab
  onTab: (tab: Tab) => void
  period: PeriodKey
  onPeriod: (period: PeriodKey) => void
  live: "live" | "reconnecting"
  showKinds: boolean
  countPlace: CountPlace
  Activity: ComponentType<VariantProps>
}) {
  const { total } = useMemo(() => makeUsers(set), [set])
  // The stream runs while the page is open, whichever tab shows.
  const feed = useSimulatedFeed(set, period, live === "live")

  return (
    <LazyMotion features={domAnimation} strict>
      <div className="flex min-h-svh flex-col bg-background">
        <Header />
        <main className="flex min-w-0 flex-1 flex-col px-4 pt-8 pb-[max(6rem,env(safe-area-inset-bottom))] sm:px-6 md:pt-12">
          <PageContainer className="gap-6">
            <PageHeader
              title="Admin"
              description="Contas e uso do app, de todos os espaços."
            />
            <Tabs
              value={tab}
              onChange={onTab}
              tabs={[
                {
                  value: "accounts",
                  label: "Contas",
                  count: countPlace === "tab" ? total : undefined,
                },
                { value: "activity", label: "Atividade" },
              ]}
            />
            <div
              key={tab}
              role="tabpanel"
              id={`panel-${tab}`}
              aria-labelledby={`tab-${tab}`}
              className="animate-quiet-fade"
            >
              {tab === "accounts" ? (
                <Accounts set={set} countPlace={countPlace} />
              ) : (
                <Activity
                  feed={feed}
                  period={period}
                  onPeriod={onPeriod}
                  live={live}
                  showKinds={showKinds}
                />
              )}
            </div>
          </PageContainer>
        </main>
      </div>
    </LazyMotion>
  )
}

function Header() {
  return (
    <header className="sticky top-0 z-40 border-b bg-card pt-[env(safe-area-inset-top)]">
      <div className="flex h-14 items-center gap-1 px-3 sm:px-5">
        <span className="flex h-9 shrink-0 items-center gap-2.5 rounded-lg px-2 font-display text-[15px] font-semibold tracking-tight">
          <LogoMark className="size-5 text-foreground" />
          <span className="max-sm:hidden">Muller Calendar</span>
        </span>
        <HeaderSlash />
        <span className="truncate px-1.5 text-sm font-medium">
          Administração
        </span>
        <div className="ml-auto flex shrink-0 items-center pr-1">
          <MemberAvatar name="Guilherme Müller" />
        </div>
      </div>
    </header>
  )
}

/**
 * Underline tabs on a hairline. One ink bar glides to the chosen tab (200ms,
 * the house ease-out); the first paint places it without moving. The panel
 * below swaps at once with the shell's 150ms fade: tabs are opened often.
 */
function Tabs({
  value,
  onChange,
  tabs,
}: {
  value: Tab
  onChange: (value: Tab) => void
  tabs: { value: Tab; label: string; count?: number | undefined }[]
}) {
  const list = useRef<HTMLDivElement>(null)
  const bar = useRef<HTMLSpanElement>(null)
  const ready = useRef(false)
  const reduce = useReducedMotion() ?? false

  useLayoutEffect(() => {
    const place = () => {
      const el = list.current?.querySelector<HTMLElement>(
        '[aria-selected="true"]'
      )
      const b = bar.current
      if (!el || !b) return
      b.style.width = `${el.offsetWidth}px`
      b.style.transform = `translateX(${el.offsetLeft}px)`
    }
    const b = bar.current
    if (b && (!ready.current || reduce)) b.style.transition = "none"
    place()
    if (b && (!ready.current || reduce)) {
      b.getBoundingClientRect()
      b.style.transition = ""
    }
    ready.current = true
    const observer = new ResizeObserver(place)
    if (list.current) observer.observe(list.current)
    return () => observer.disconnect()
  }, [value, tabs, reduce])

  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return
    const i = tabs.findIndex((t) => t.value === value)
    const next =
      tabs[
        (i + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length
      ]
    onChange(next.value)
    list.current?.querySelector<HTMLElement>(`#tab-${next.value}`)?.focus()
  }

  return (
    <div
      ref={list}
      role="tablist"
      aria-label="Seções do admin"
      onKeyDown={onKeyDown}
      className="relative -mt-1 flex gap-6 border-b max-sm:gap-0"
    >
      {tabs.map((t) => {
        const selected = t.value === value
        return (
          <button
            key={t.value}
            id={`tab-${t.value}`}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={`panel-${t.value}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(t.value)}
            className={cn(
              "flex h-10 items-center gap-2 rounded-t-md text-sm font-medium transition-colors duration-150 outline-none select-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-3 focus-visible:ring-ring/50 max-sm:h-11 max-sm:flex-1 max-sm:justify-center",
              selected
                ? "text-foreground"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            {t.label}
            {t.count !== undefined ? (
              <span
                title={`${formatNumber(t.count)} contas`}
                className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[11px] leading-none font-normal text-muted-foreground tabular-nums"
              >
                {formatCompact(t.count)}
              </span>
            ) : null}
          </button>
        )
      })}
      <span
        ref={bar}
        aria-hidden
        className="pointer-events-none absolute -bottom-px left-0 h-0.5 w-0 rounded-full bg-foreground transition-[transform,width] duration-200 ease-[var(--ease-out-strong)]"
      />
    </div>
  )
}

function Accounts({
  set,
  countPlace,
}: {
  set: DataSet
  countPlace: CountPlace
}) {
  const reduce = useReducedMotion() ?? false
  const variants = useMemo(() => rowVariants(reduce), [reduce])
  const { users, total } = useMemo(() => makeUsers(set), [set])
  const [query, setQuery] = useState("")
  const q = query.trim().toLowerCase()
  const shown = q
    ? users.filter((u) => u.name.toLowerCase().includes(q))
    : users
  const notice = (what: string) => () => toast(`Protótipo: ${what}`)

  const trailing =
    q !== ""
      ? shown.length === 1
        ? "1 resultado"
        : `${formatNumber(shown.length)} resultados`
      : countPlace === "field"
        ? `${formatCompact(total)} contas`
        : null

  return (
    <section aria-label="Contas" className="flex flex-col gap-3">
      <InputGroup className="h-10 w-full max-md:h-11">
        <InputGroupAddon>
          <IconSearch aria-hidden />
        </InputGroupAddon>
        <InputGroupInput
          type="search"
          value={query}
          placeholder="Buscar por nome ou e-mail completo"
          aria-label="Buscar contas por nome ou pelo e-mail completo"
          autoComplete="off"
          spellCheck={false}
          className="max-md:text-base"
          onChange={(event) => setQuery(event.target.value)}
        />
        {trailing ? (
          <InputGroupAddon align="inline-end">
            <span
              aria-live="polite"
              className="font-mono text-xs text-muted-foreground tabular-nums"
            >
              {trailing}
            </span>
          </InputGroupAddon>
        ) : null}
      </InputGroup>
      {shown.length === 0 ? (
        <output className="block rounded-xl border border-dashed px-5 py-10 text-center text-sm text-pretty text-muted-foreground">
          Nenhuma conta encontrada para “{query.trim()}”. Para buscar por
          e-mail, digite o endereço completo.
        </output>
      ) : (
        <ul
          aria-label="Contas"
          className="divide-y overflow-hidden rounded-xl border bg-card text-card-foreground"
        >
          {shown.map((user) => (
            <UserRow
              key={user.id}
              user={user}
              instant
              reduce={reduce}
              variants={variants}
              actions={{
                onBan: notice("suspender"),
                onUnban: notice("reativar"),
                onRevoke: notice("encerrar sessões"),
                onRemove: notice("remover"),
              }}
            />
          ))}
        </ul>
      )}
    </section>
  )
}
