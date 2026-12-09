/* oxlint-disable -- throwaway prototype: removed once a variant is chosen */
import type { AdminUser } from "@/lib/admin/queries"

/**
 * Made-up data for the admin prototypes. The activity series follows a
 * believable week (busy weekdays from 8h to 19h, quiet nights and weekends);
 * "Pior caso" pushes every number to its extreme, "Vazio" has nothing.
 */

export type DataSet = "demo" | "worst" | "empty"

/* ---- Periods ---- */

export type RangeKey =
  | "today"
  | "24h"
  | "7d"
  | "30d"
  | "90d"
  | "month"
  | "last-month"
  | "year"

export type Unit = "hour" | "6h" | "day" | "week"

export const RANGES: Record<
  RangeKey,
  { name: string; short: string; previous: string }
> = {
  today: { name: "Hoje", short: "Hoje", previous: "ontem, até a mesma hora" },
  "24h": {
    name: "Últimas 24 horas",
    short: "24 h",
    previous: "às 24 h anteriores",
  },
  "7d": {
    name: "Últimos 7 dias",
    short: "7 dias",
    previous: "aos 7 dias anteriores",
  },
  "30d": {
    name: "Últimos 30 dias",
    short: "30 dias",
    previous: "aos 30 dias anteriores",
  },
  "90d": {
    name: "Últimos 90 dias",
    short: "90 dias",
    previous: "aos 90 dias anteriores",
  },
  month: {
    name: "Este mês",
    short: "Este mês",
    previous: "ao mês passado, até o mesmo dia",
  },
  "last-month": {
    name: "Mês passado",
    short: "Mês passado",
    previous: "ao mês anterior",
  },
  year: {
    name: "Este ano",
    short: "Este ano",
    previous: "ao ano passado, até a mesma semana",
  },
}

/** In menu order, grouped by a separator. */
export const RANGE_GROUPS: RangeKey[][] = [
  ["today", "24h"],
  ["7d", "30d", "90d"],
  ["month", "last-month", "year"],
]

export const RANGE_KEYS = RANGE_GROUPS.flat()

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR

export type Window = {
  unit: Unit
  /** Bucket starts; the last bucket ends at `end`. */
  starts: number[]
  end: number
  previousStarts: number[]
  previousEnd: number
}

const at = (y: number, m: number, d: number, h = 0) =>
  new Date(y, m, d, h).getTime()

function days(from: Date, to: Date) {
  const starts: number[] = []
  for (let d = new Date(from); d < to; d.setDate(d.getDate() + 1)) {
    starts.push(d.getTime())
  }
  return starts
}

function weeks(from: Date, to: Date) {
  const starts: number[] = []
  for (let d = new Date(from); d < to; d.setDate(d.getDate() + 7)) {
    starts.push(d.getTime())
  }
  return starts
}

/**
 * The buckets a period is drawn with, in local time (days stay whole across
 * daylight saving). Rolling periods end with the bucket that holds now;
 * calendar periods span the whole month or year, so the line stops at now
 * and the empty rest says how much is left.
 */
export function rangeWindow(key: RangeKey, now = Date.now()): Window {
  const n = new Date(now)
  const y = n.getFullYear()
  const m = n.getMonth()
  const d = n.getDate()
  const rolling = (unit: Unit, size: number, count: number, end: number) => {
    const starts = Array.from(
      { length: count },
      (_, i) => end - (count - i) * size
    )
    return {
      unit,
      starts,
      end,
      previousStarts: starts.map((s) => s - count * size),
      previousEnd: starts[0]!,
    }
  }
  switch (key) {
    case "today": {
      const starts = Array.from({ length: 24 }, (_, h) => at(y, m, d, h))
      return {
        unit: "hour",
        starts,
        end: at(y, m, d + 1),
        previousStarts: Array.from({ length: 24 }, (_, h) =>
          at(y, m, d - 1, h)
        ),
        previousEnd: at(y, m, d),
      }
    }
    case "24h":
      return rolling("hour", HOUR, 24, at(y, m, d, n.getHours() + 1))
    case "7d":
      return rolling(
        "6h",
        6 * HOUR,
        28,
        at(y, m, d, Math.floor(n.getHours() / 6) * 6 + 6)
      )
    case "30d":
    case "90d": {
      const count = key === "30d" ? 30 : 90
      const starts = days(new Date(y, m, d - count + 1), new Date(y, m, d + 1))
      return {
        unit: "day",
        starts,
        end: at(y, m, d + 1),
        previousStarts: days(
          new Date(y, m, d - 2 * count + 1),
          new Date(y, m, d - count + 1)
        ),
        previousEnd: starts[0]!,
      }
    }
    case "month":
    case "last-month": {
      const k = key === "month" ? 0 : -1
      return {
        unit: "day",
        starts: days(new Date(y, m + k, 1), new Date(y, m + k + 1, 1)),
        end: at(y, m + k + 1, 1),
        previousStarts: days(new Date(y, m + k - 1, 1), new Date(y, m + k, 1)),
        previousEnd: at(y, m + k, 1),
      }
    }
    case "year":
      return {
        unit: "week",
        starts: weeks(new Date(y, 0, 1), new Date(y + 1, 0, 1)),
        end: at(y + 1, 0, 1),
        previousStarts: weeks(new Date(y - 1, 0, 1), new Date(y, 0, 1)),
        previousEnd: at(y, 0, 1),
      }
  }
}

/* ---- Activity ---- */

export type Bucket = {
  start: number
  end: number
  /** Null for a bucket that has not started yet. */
  count: number | null
}

export type Activity = {
  range: RangeKey
  unit: Unit
  buckets: Bucket[]
  /** The period before, bucket by bucket (it may be a day shorter or longer). */
  previous: number[]
  total: number
  /** The period before, up to the same point. */
  previousTotal: number
  spaces: number
  people: number
  byKind: { kind: string; count: number }[]
}

function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** How busy an hour of the week is, 0..1. */
function weight(date: Date) {
  const day = date.getDay()
  const hour = date.getHours() + date.getMinutes() / 60
  const weekend = day === 0 || day === 6
  const work =
    Math.exp(-((hour - 11) ** 2) / 10) + 0.8 * Math.exp(-((hour - 16) ** 2) / 8)
  const night = hour < 7 || hour > 22 ? 0.05 : 0.18
  return (weekend ? 0.25 : 1) * (work + night)
}

export function makeActivity(
  set: DataSet,
  range: RangeKey,
  now = Date.now()
): Activity {
  const win = rangeWindow(range, now)
  const random = rng(range.length * 7919 + win.starts.length)
  const scale = set === "worst" ? 9400 : set === "empty" ? 0 : 26
  // A slow upward drift, so a year reads as growth, not as noise.
  const drift = (t: number) => 1 + (t - now) / (400 * 24 * HOUR)

  const sample = (from: number, to: number, factor: number) => {
    let total = 0
    for (let t = from; t < Math.min(to, now); t += HOUR) {
      const part = Math.min(1, (Math.min(to, now) - t) / HOUR)
      total +=
        weight(new Date(t)) *
        scale *
        factor *
        drift(t) *
        part *
        (0.7 + random() * 0.6)
    }
    return Math.round(total)
  }

  const ends = (starts: number[], end: number) =>
    starts.map((_, i) => starts[i + 1] ?? end)
  const curEnds = ends(win.starts, win.end)
  const prevEnds = ends(win.previousStarts, win.previousEnd)

  const buckets: Bucket[] = win.starts.map((start, i) => ({
    start,
    end: curEnds[i]!,
    count: start > now ? null : sample(start, curEnds[i]!, 1),
  }))
  if (set === "worst") {
    const spike = Math.floor(buckets.filter((b) => b.count !== null).length / 3)
    buckets[spike]!.count = (buckets[spike]!.count ?? 0) * 14
  }
  const previous = win.previousStarts.map((s, i) =>
    sample(s, prevEnds[i]!, 0.86)
  )

  // Up to the same point: as many buckets, the last one cut at the same share.
  const live = buckets.findIndex((b) => b.end > now)
  let previousTotal = 0
  previous.forEach((v, i) => {
    if (live === -1 || i < live) previousTotal += v
    else if (i === live) {
      const b = buckets[live]!
      previousTotal += v * ((now - b.start) / (b.end - b.start))
    }
  })

  const total = buckets.reduce((sum, b) => sum + (b.count ?? 0), 0)
  const shares = [
    ["Eventos", 0.71],
    ["Membros e convites", 0.11],
    ["Calendários", 0.09],
    ["Modelos", 0.06],
    ["Espaços", 0.03],
  ] as const

  return {
    range,
    unit: win.unit,
    buckets,
    previous,
    total,
    previousTotal: Math.round(previousTotal),
    spaces:
      set === "worst"
        ? 12_408
        : set === "empty"
          ? 0
          : Math.max(3, Math.round(total / 61)),
    people:
      set === "worst"
        ? 48_771
        : set === "empty"
          ? 0
          : Math.max(4, Math.round(total / 23)),
    byKind: shares.map(([kind, share]) => ({
      kind,
      count: Math.round(total * share),
    })),
  }
}

/* ---- Accounts ---- */

const NAMES = [
  "Ana Beatriz Souza",
  "Carlos Eduardo Lima",
  "Fernanda Oliveira",
  "João Pedro Martins",
  "Mariana Costa",
  "Rafael Almeida",
  "Juliana Ribeiro",
  "Lucas Fernandes",
  "Patrícia Gomes",
  "Bruno Carvalho",
  "Camila Rocha",
  "Diego Barbosa",
]

const WORST_NAMES = [
  "Maria Aparecida dos Santos de Albuquerque Cavalcanti Figueiredo",
  "X",
  "Joãozinho🎉🎉 da Silva",
  "Александра Смирнова",
  "مريم العبدالله",
  "Wolfeschlegelsteinhausenbergerdorffvoralternwarengewissenhaft",
]

function user(
  index: number,
  name: string,
  extra: Partial<AdminUser> = {}
): AdminUser {
  const handle = name
    .normalize("NFD")
    .replace(/[^a-zA-Z]/g, "")
    .toLowerCase()
  return {
    id: `u${index}`,
    name,
    email: `${handle.slice(0, 2) || "x"}•••@${index % 3 ? "gmail.com" : "muller.sh"}`,
    createdAt: new Date(Date.now() - index * 3.7 * DAY).toISOString(),
    isAdmin: false,
    isMe: false,
    ban: null,
    sessions: (index * 7) % 4,
    ownsSharedSpace: index % 4 === 1,
    ...extra,
  }
}

export function makeUsers(set: DataSet): { users: AdminUser[]; total: number } {
  if (set === "empty") {
    return {
      users: [
        user(0, "Guilherme Müller", { isAdmin: true, isMe: true, sessions: 2 }),
      ],
      total: 1,
    }
  }
  const names = set === "worst" ? [...WORST_NAMES, ...NAMES] : NAMES
  const users = [
    user(0, "Guilherme Müller", { isAdmin: true, isMe: true, sessions: 2 }),
    ...names.map((name, i) =>
      user(
        i + 1,
        name,
        i === 2
          ? {
              ban: {
                reason: "Spam nos convites.",
                expiresAt: new Date(Date.now() + 5 * DAY).toISOString(),
              },
            }
          : {}
      )
    ),
  ]
  return { users, total: set === "worst" ? 128_394 : users.length }
}
