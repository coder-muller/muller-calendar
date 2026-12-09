/* oxlint-disable -- throwaway prototype: removed once a variant is chosen */
import type { AdminUser } from "@/lib/admin/queries"

/**
 * Made-up data for the admin prototypes. The activity series follows a
 * believable week (busy weekdays from 8h to 19h, quiet nights and weekends);
 * "Pior caso" pushes every number to its extreme, "Vazio" has nothing.
 */

export type DataSet = "demo" | "worst" | "empty"

export type PeriodKey = "24h" | "7d" | "30d" | "90d"

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR

export const PERIODS: Record<
  PeriodKey,
  {
    label: string
    name: string
    bucketMs: number
    count: number
    previous: string
  }
> = {
  "24h": {
    label: "24 h",
    name: "Últimas 24 horas",
    bucketMs: HOUR,
    count: 24,
    previous: "às 24 h anteriores",
  },
  "7d": {
    label: "7 dias",
    name: "Últimos 7 dias",
    bucketMs: 6 * HOUR,
    count: 28,
    previous: "aos 7 dias anteriores",
  },
  "30d": {
    label: "30 dias",
    name: "Últimos 30 dias",
    bucketMs: DAY,
    count: 30,
    previous: "aos 30 dias anteriores",
  },
  "90d": {
    label: "90 dias",
    name: "Últimos 90 dias",
    bucketMs: DAY,
    count: 90,
    previous: "aos 90 dias anteriores",
  },
}

export const PERIOD_KEYS = Object.keys(PERIODS) as PeriodKey[]

export type Bucket = { start: number; count: number }

export type Activity = {
  period: PeriodKey
  buckets: Bucket[]
  /** The same span just before, bucket by bucket, for the comparison. */
  previous: number[]
  total: number
  previousTotal: number
  spaces: number
  people: number
  /** [weekday 0=dom..6=sáb][hour 0..23] */
  rhythm: number[][]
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

function alignedEnd(bucketMs: number, now: number) {
  const offset = new Date(now).getTimezoneOffset() * 60 * 1000
  return Math.floor((now - offset) / bucketMs) * bucketMs + offset + bucketMs
}

export function makeActivity(
  set: DataSet,
  period: PeriodKey,
  now = Date.now()
): Activity {
  const { bucketMs, count } = PERIODS[period]
  const end = alignedEnd(bucketMs, now)
  const random = rng(period.length * 7919 + count)
  const scale = set === "worst" ? 9400 : set === "empty" ? 0 : 26

  const sample = (start: number, factor: number) => {
    let total = 0
    for (let t = start; t < start + bucketMs; t += HOUR) {
      total += weight(new Date(t)) * scale * factor * (0.7 + random() * 0.6)
    }
    return Math.round(total)
  }

  const buckets: Bucket[] = []
  const previous: number[] = []
  for (let i = count - 1; i >= 0; i--) {
    const start = end - (i + 1) * bucketMs
    let value = sample(start, 1)
    // The bucket in progress holds only the part that already happened.
    if (i === 0)
      value = Math.round(value * Math.min(1, (now - start) / bucketMs))
    // One wild spike in the worst case (a bulk import).
    if (set === "worst" && i === Math.floor(count / 3)) value *= 14
    buckets.push({ start, count: value })
    previous.push(sample(start - count * bucketMs, 0.86))
  }

  const total = buckets.reduce((sum, b) => sum + b.count, 0)
  const previousTotal = previous.reduce((sum, v) => sum + v, 0)

  const rhythm = Array.from({ length: 7 }, (_, day) =>
    Array.from({ length: 24 }, (_, hour) => {
      const d = new Date(2026, 11, 6 + day, hour, 30)
      return Math.round(
        weight(d) *
          scale *
          (period === "24h" ? 1 : count / 7) *
          (0.8 + random() * 0.4)
      )
    })
  )

  const shares = [
    ["Eventos", 0.71],
    ["Calendários", 0.09],
    ["Membros e convites", 0.11],
    ["Modelos", 0.06],
    ["Espaços", 0.03],
  ] as const

  return {
    period,
    buckets,
    previous,
    total,
    previousTotal,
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
    rhythm,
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
