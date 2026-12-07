/**
 * Builds the `calendar_perf` database: drops and recreates it, runs the
 * migrations and inflates it with a deterministic, realistic dataset (see
 * README.md). Never touches the app's own database.
 *
 *   bun run perf:seed
 */
// Seeding runs step by step on purpose: the rows of each step reference ids and
// rolls produced by the previous one, so the order is part of the data.
/* oxlint-disable eslint/no-await-in-loop */
import { join, resolve } from "node:path"

import { drizzle } from "drizzle-orm/postgres-js"
import { migrate } from "drizzle-orm/postgres-js/migrator"
import postgres from "postgres"

import {
  expandSeries,
  recurrenceRuleSchema,
  type Occurrence,
  type RecurrenceRule,
  type Weekday,
} from "../../src/calendar/recurrence"
import { resolveSeriesColumns } from "../../src/calendar/series"
import { CALENDAR_COLORS } from "../../src/calendar/shared"
import {
  DEFAULT_HOLIDAY_CATEGORIES,
  HOLIDAYS_CALENDAR_COLOR,
  HOLIDAYS_CALENDAR_NAME,
} from "../../src/calendar/holidays"
import { generateRoleKey } from "../../src/spaces/role-key"
import { DEFAULT_ROLES } from "../../src/spaces/shared"
import {
  PERF_DB_NAME,
  maintenanceDatabaseUrl,
  perfDatabaseUrl,
} from "./session"

const API_ROOT = resolve(import.meta.dir, "../..")
const started = performance.now()

// ---------------------------------------------------------------------------
// Volumes
// ---------------------------------------------------------------------------

/**
 * `--scale 0.1` seeds a tenth of the history (quicker seeds and benches); the
 * weeks around today keep their full density, so the views look the same.
 */
const scaleArg = process.argv.indexOf("--scale")
const SCALE = scaleArg >= 0 ? Number(process.argv[scaleArg + 1]) : 1
if (!(SCALE > 0 && SCALE <= 1)) throw new Error("--scale must be in (0, 1]")
const scaled = (n: number) => Math.round(n * SCALE)

const MAIN_SINGLES = scaled(400_000)
const MAIN_SERIES = scaled(3_000)
const MAIN_OVERRIDES = scaled(10_000)
const MAIN_ACTIVITY_TARGET = scaled(600_000)
const MAIN_AUDIT = scaled(300_000)
const EXTRA_SPACE_EVENTS = scaled(20_000)
const EXTRA_SPACE_AUDIT = scaled(3_000)
/** Events that only have their "created" entry. */
const CREATED_ONLY = scaled(125_000)
const MAIN_MEMBERS = 80 // besides the owner

// ---------------------------------------------------------------------------
// Deterministic randomness
// ---------------------------------------------------------------------------

function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const rand = mulberry32(20261207)
const int = (min: number, max: number) =>
  min + Math.floor(rand() * (max - min + 1))
const chance = (p: number) => rand() < p
function pick<T>(items: readonly T[]): T {
  return items[Math.floor(rand() * items.length)]
}
function weighted<T>(items: readonly T[], weights: readonly number[]): T {
  let total = 0
  for (const w of weights) total += w
  let r = rand() * total
  for (let i = 0; i < items.length; i++) {
    r -= weights[i]
    if (r < 0) return items[i]
  }
  return items[items.length - 1]
}

const HEX = "0123456789abcdef"
function uuid() {
  const bytes = Array.from({ length: 16 }, () => Math.floor(rand() * 256))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  let out = ""
  for (let i = 0; i < 16; i++) {
    if (i === 4 || i === 6 || i === 8 || i === 10) out += "-"
    const b = bytes[i]
    out += HEX[b >> 4] + HEX[b & 15]
  }
  return out
}

// ---------------------------------------------------------------------------
// Time helpers
// ---------------------------------------------------------------------------

const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR
/** The "today" of the dataset: the benchmark windows are built around it. */
const NOW = Date.UTC(2026, 11, 7, 12, 0, 0)
const RANGE_START = Date.UTC(2022, 0, 1)
const RANGE_END = Date.UTC(2027, 11, 31)
/** Dense window around today. */
const HOT_FROM = Date.UTC(2026, 10, 15)
const HOT_TO = Date.UTC(2027, 0, 15)
/** São Paulo is UTC-3 all year since 2019. */
const SP_OFFSET = 3 * HOUR
const ZONE = "America/Sao_Paulo"

const iso = (ms: number) => new Date(ms).toISOString()
const dayString = (ms: number) => iso(ms).slice(0, 10)

// ---------------------------------------------------------------------------
// Portuguese text
// ---------------------------------------------------------------------------

const FIRST_NAMES = [
  "Ana",
  "Bruno",
  "Carla",
  "Daniel",
  "Eduarda",
  "Felipe",
  "Gabriela",
  "Henrique",
  "Isabela",
  "João",
  "Karina",
  "Lucas",
  "Mariana",
  "Nicolas",
  "Olivia",
  "Pedro",
  "Quitéria",
  "Rafael",
  "Sofia",
  "Thiago",
  "Ursula",
  "Vinícius",
  "Wanda",
  "Xavier",
  "Yasmin",
  "Zeca",
  "Beatriz",
  "Caio",
  "Débora",
  "Eduardo",
  "Fernanda",
  "Gustavo",
  "Helena",
  "Igor",
  "Juliana",
  "Leonardo",
  "Marcela",
  "Natália",
  "Otávio",
  "Paula",
] as const
const LAST_NAMES = [
  "Silva",
  "Souza",
  "Oliveira",
  "Santos",
  "Pereira",
  "Lima",
  "Costa",
  "Ribeiro",
  "Almeida",
  "Carvalho",
  "Gomes",
  "Martins",
  "Araújo",
  "Barbosa",
  "Rocha",
  "Dias",
  "Nascimento",
  "Moreira",
  "Cardoso",
  "Teixeira",
  "Cavalcanti",
  "Müller",
] as const

const TOPICS = [
  "alinhamento",
  "planejamento",
  "revisão",
  "kickoff",
  "retrospectiva",
  "1:1",
  "daily",
  "apresentação",
  "treinamento",
  "onboarding",
  "workshop",
  "demo",
  "sincronização",
  "status",
  "brainstorm",
  "entrevista",
  "almoço",
  "café",
  "webinar",
  "fechamento",
  "planilha de custos",
  "plano de ação",
  "plataforma",
  "priorização",
  "acompanhamento",
] as const
const CONTEXTS = [
  "de produto",
  "do time",
  "com o cliente",
  "financeiro",
  "de vendas",
  "de marketing",
  "da diretoria",
  "de engenharia",
  "de suporte",
  "do projeto Atlas",
  "do projeto Orion",
  "trimestral",
  "semanal",
  "de OKRs",
  "de roadmap",
  "de campanha",
  "de contratos",
  "de resultados",
  "de orçamento",
  "de design",
  "de compras",
  "jurídico",
  "de RH",
  "da operação",
  "de parceiros",
] as const
const SENTENCES = [
  "Revisar os números do trimestre e definir os próximos passos.",
  "Pauta: prioridades da semana, bloqueios e pedidos de ajuda.",
  "Trazer o material atualizado e as dúvidas em aberto.",
  "Apresentar o planejamento e alinhar expectativas com todos os envolvidos.",
  "Discutir o orçamento e a reunião com o fornecedor.",
  "Conversa rápida para destravar a entrega do cliente.",
  "Participantes: time de produto, design e engenharia.",
  "Gravação disponível depois no drive compartilhado.",
  "Confirmar presença até o dia anterior, por favor.",
  "Levar notebook; a sala tem projetor e videoconferência.",
  "Revisão do plano de contingência e dos riscos mapeados.",
  "Alinhar a comunicação com o cliente antes do lançamento.",
  "Definir responsáveis, prazos e critérios de aceite.",
  "Retrospectiva: o que funcionou, o que não funcionou e o que vamos tentar.",
  "Discussão aberta sobre o roadmap do próximo semestre.",
  "Atenção: horário pode mudar conforme a agenda da diretoria.",
] as const

function personName() {
  return `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`
}

function eventTitle() {
  const r = rand()
  const topic = pick(TOPICS)
  const context = pick(CONTEXTS)
  if (r < 0.14) return `Reunião ${context}`
  if (r < 0.24) return `Reunião de ${topic}`
  if (r < 0.3) return `Reunião com ${pick(FIRST_NAMES)}`
  if (r < 0.42) return `${topic[0].toUpperCase()}${topic.slice(1)} ${context}`
  if (r < 0.5) return `Planejamento ${context}`
  if (r < 0.56) return `Plano de ação ${context}`
  if (r < 0.64) return `Call com ${personName()}`
  if (r < 0.7) return `Entrevista - candidato ${int(1, 400)}`
  if (r < 0.76) return `Almoço com ${pick(FIRST_NAMES)}`
  if (r < 0.84) return `${topic[0].toUpperCase()}${topic.slice(1)}: ${context}`
  if (r < 0.9) return `Revisão de ${topic} - ${context}`
  if (r < 0.95) return `Visita ao cliente ${pick(LAST_NAMES)}`
  return `Entrega ${context} #${int(1, 999)}`
}

function eventDescription() {
  if (chance(0.45)) return null
  const n = chance(0.15) ? int(4, 10) : int(1, 3)
  return Array.from({ length: n }, () => pick(SENTENCES)).join(" ")
}

function randomToken(chars: string, length: number) {
  let out = ""
  for (let i = 0; i < length; i++)
    out += chars[Math.floor(rand() * chars.length)]
  return out
}
const LOWER = "abcdefghijklmnopqrstuvwxyz"
function randomLink() {
  const r = rand()
  if (r < 0.5)
    return `https://meet.google.com/${randomToken(LOWER, 3)}-${randomToken(LOWER, 4)}-${randomToken(LOWER, 3)}`
  if (r < 0.75)
    return `https://zoom.us/j/${int(10_000_000_000, 99_999_999_999)}`
  if (r < 0.9)
    return `https://teams.microsoft.com/l/meetup-join/${randomToken(LOWER + "0123456789", 24)}`
  return `https://docs.google.com/document/d/${randomToken(LOWER + "0123456789", 28)}/edit`
}
function eventLinks() {
  if (!chance(0.2)) return []
  const links = [randomLink()]
  if (chance(0.25)) links.push(randomLink())
  return links
}

// ---------------------------------------------------------------------------
// Bulk insert through unnest (every column travels as a text[] and is cast)
// ---------------------------------------------------------------------------

type ColType = "text" | "tstz" | "ts" | "bool" | "jsonb" | "textarr" | "tstzarr"
type Cell = string | null
const CASTS: Record<ColType, string> = {
  text: "",
  tstz: "::timestamptz",
  ts: "::timestamp",
  bool: "::boolean",
  jsonb: "::jsonb",
  textarr: "::text[]",
  tstzarr: "::timestamptz[]",
}

/** A Postgres array literal of strings. */
function arr(values: readonly string[]) {
  if (values.length === 0) return "{}"
  return `{${values
    .map((v) => `"${v.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`)
    .join(",")}}`
}
const json = (value: unknown) => JSON.stringify(value)
const bool = (value: boolean) => (value ? "t" : "f")

const BATCH = 10_000

class Bulk {
  private rows: Cell[][] = []
  total = 0
  constructor(
    private readonly sql: postgres.Sql,
    readonly table: string,
    private readonly cols: readonly (readonly [string, ColType])[],
    private readonly batch = BATCH
  ) {}

  async add(row: Cell[]) {
    this.rows.push(row)
    if (this.rows.length >= this.batch) await this.flush()
  }

  async flush() {
    const rows = this.rows
    if (rows.length === 0) return
    this.rows = []
    const names = this.cols.map(([name]) => name).join(", ")
    const selects = this.cols
      .map(([, type], i) => `u.c${i}${CASTS[type]}`)
      .join(", ")
    const unnest = this.cols.map((_, i) => `$${i + 1}::text[]`).join(", ")
    const aliases = this.cols.map((_, i) => `c${i}`).join(", ")
    const params = this.cols.map((_, i) => rows.map((row) => row[i] ?? null))
    await this.sql.unsafe(
      `insert into ${this.table} (${names}) select ${selects} from unnest(${unnest}) as u(${aliases})`,
      params
    )
    this.total += rows.length
  }
}

const log = (message: string) =>
  console.log(
    `[${((performance.now() - started) / 1000).toFixed(1)}s] ${message}`
  )

// ---------------------------------------------------------------------------
// Database
// ---------------------------------------------------------------------------

async function recreateDatabase() {
  const admin = postgres(maintenanceDatabaseUrl(), {
    max: 1,
    onnotice: () => {},
  })
  await admin.unsafe(`drop database if exists ${PERF_DB_NAME} with (force)`)
  await admin.unsafe(`create database ${PERF_DB_NAME}`)
  await admin.end()
}

type Role = { id: string; key: string; label: string }
type Calendar = {
  id: string
  name: string
  color: string
  kind: "standard" | "holidays"
  ownerIdx: number | null
  weight: number
}
type Space = {
  id: string
  name: string
  slug: string
  memberIdx: number[]
  calendars: Calendar[]
}

type UserRow = { id: string; name: string; email: string }

/** Per-event data kept for the activity and audit phases. */
type EventMeta = {
  ids: string[]
  titles: string[]
  start: number[]
  end: number[]
  allDay: boolean[]
  cal: number[]
  creator: number[]
  createdAt: number[]
}
const emptyMeta = (): EventMeta => ({
  ids: [],
  titles: [],
  start: [],
  end: [],
  allDay: [],
  cal: [],
  creator: [],
  createdAt: [],
})

/** Day-by-day event counts: dense around today, weekday-heavy elsewhere. */
function planCounts(total: number, hot: boolean) {
  const days: { t: number; w: number; hot: boolean }[] = []
  for (let t = RANGE_START; t <= RANGE_END; t += DAY) {
    const dow = new Date(t).getUTCDay()
    days.push({
      t,
      w: dow === 0 ? 0.06 : dow === 6 ? 0.12 : 1,
      hot: hot && t >= HOT_FROM && t <= HOT_TO,
    })
  }
  const counts = Array.from({ length: days.length }, () => 0)
  let fixed = 0
  let weightSum = 0
  days.forEach((d, i) => {
    if (d.hot) {
      counts[i] = d.w >= 1 ? int(70, 130) : int(10, 30)
      fixed += counts[i]
    } else weightSum += d.w
  })
  const scale = (total - fixed) / weightSum
  days.forEach((d, i) => {
    if (!d.hot) counts[i] = Math.floor(d.w * scale + rand())
  })
  return { days, counts }
}

async function main() {
  log(`recreating ${PERF_DB_NAME}`)
  await recreateDatabase()

  const sql = postgres(perfDatabaseUrl(), {
    max: 1,
    connection: { TimeZone: "UTC", synchronous_commit: "off" },
    onnotice: () => {},
  })
  log("running migrations")
  await migrate(drizzle(sql), { migrationsFolder: join(API_ROOT, "drizzle") })

  // ------------------------------------------------------------------ users
  const users: UserRow[] = []
  const usersBulk = new Bulk(sql, "users", [
    ["id", "text"],
    ["name", "text"],
    ["email", "text"],
    ["email_verified", "bool"],
    ["created_at", "ts"],
    ["updated_at", "ts"],
    ["role", "text"],
    ["banned", "bool"],
  ])
  const FIXED = [
    ["Olívia Dona", "owner@perf.local"],
    ["Marcos Membro", "member@perf.local"],
    ["Iara Estagiária", "intern@perf.local"],
  ] as const
  const totalUsers = MAIN_MEMBERS + 1
  const usedNames = new Set<string>()
  for (let i = 0; i < totalUsers; i++) {
    let name: string
    let email: string
    const fixed = FIXED[i]
    if (fixed) {
      ;[name, email] = fixed
    } else {
      do name = personName()
      while (usedNames.has(name))
      email = `user${i}@perf.local`
    }
    usedNames.add(name)
    const row = { id: uuid(), name, email }
    users.push(row)
    const created = iso(Date.UTC(2021, 11, 1) + int(0, 400) * DAY)
    await usersBulk.add([
      row.id,
      name,
      email,
      "t",
      created,
      created,
      "user",
      "f",
    ])
  }
  await usersBulk.flush()
  const OWNER = 0
  const MEMBER = 1
  const INTERN = 2
  log(`users: ${users.length}`)

  // ----------------------------------------------------------------- spaces
  const orgsBulk = new Bulk(sql, "organizations", [
    ["id", "text"],
    ["name", "text"],
    ["slug", "text"],
    ["created_at", "ts"],
  ])
  const rolesBulk = new Bulk(sql, "organization_roles", [
    ["id", "text"],
    ["organization_id", "text"],
    ["role", "text"],
    ["permission", "text"],
    ["created_at", "ts"],
    ["label", "text"],
  ])
  const membersBulk = new Bulk(sql, "members", [
    ["id", "text"],
    ["organization_id", "text"],
    ["user_id", "text"],
    ["role", "text"],
    ["created_at", "ts"],
  ])
  const calendarsBulk = new Bulk(sql, "calendars", [
    ["id", "text"],
    ["organization_id", "text"],
    ["name", "text"],
    ["color", "text"],
    ["visibility", "text"],
    ["kind", "text"],
    ["holiday_categories", "textarr"],
    ["owner_id", "text"],
    ["created_by", "text"],
    ["created_at", "ts"],
    ["updated_at", "ts"],
  ])
  const restrictionsBulk = new Bulk(sql, "role_calendar_restrictions", [
    ["role_id", "text"],
    ["organization_id", "text"],
  ])
  const accessBulk = new Bulk(sql, "role_calendar_access", [
    ["role_id", "text"],
    ["calendar_id", "text"],
    ["organization_id", "text"],
    ["level", "text"],
  ])
  const prefsBulk = new Bulk(sql, "calendar_preferences", [
    ["calendar_id", "text"],
    ["user_id", "text"],
    ["hidden", "bool"],
  ])

  const SHARED_NAMES = [
    "Geral",
    "Reuniões",
    "Produto",
    "Engenharia",
    "Marketing",
    "Comercial",
    "RH",
    "Financeiro",
    "Suporte",
    "Design",
    "Eventos",
    "Treinamentos",
    "Planejamento",
    "Operações",
    "Jurídico",
    "Diretoria",
    "Clientes",
    "Onboarding",
    "Social",
    "Viagens",
  ]
  const PRIVATE_NAMES = [
    "Pessoal",
    "Foco",
    "Consultas",
    "Estudos",
    "Lembretes",
    "Academia",
    "Família",
    "Rascunhos",
    "Anotações",
  ]

  // Main space: members and roles.
  const mainId = uuid()
  const internRole: Role = {
    id: uuid(),
    key: generateRoleKey("Estagiário"),
    label: "Estagiário",
  }
  const adminRole: Role = { id: uuid(), key: "admin", label: "Administrador" }
  const memberRole: Role = { id: uuid(), key: "member", label: "Membro" }
  const mainCreated = Date.UTC(2021, 11, 15)
  await orgsBulk.add([mainId, "Perf", "perf", iso(mainCreated)])
  for (const def of DEFAULT_ROLES) {
    const role = def.key === "admin" ? adminRole : memberRole
    await rolesBulk.add([
      role.id,
      mainId,
      def.key,
      JSON.stringify(def.permissions),
      iso(mainCreated),
      def.label,
    ])
  }
  await rolesBulk.add([
    internRole.id,
    mainId,
    internRole.key,
    JSON.stringify({}),
    iso(mainCreated),
    internRole.label,
  ])
  const memberRoleOf: string[] = [] // user index -> members.role
  for (let i = 0; i < users.length; i++) {
    let role = memberRole.key
    if (i === OWNER) role = "owner"
    else if (i === INTERN || (i >= 70 && i < 79)) role = internRole.key
    else if (i >= 3 && i < 8) role = adminRole.key
    memberRoleOf.push(role)
    await membersBulk.add([
      uuid(),
      mainId,
      users[i].id,
      role,
      iso(mainCreated + int(0, 300) * DAY),
    ])
  }

  await orgsBulk.flush()
  await rolesBulk.flush()
  await membersBulk.flush()

  // Main space: calendars (20 shared, 9 private, 1 holidays).
  const mainCalendars: Calendar[] = []
  const calOrder = { n: 0 }
  const addCalendar = async (
    orgId: string,
    calendar: Calendar,
    creatorIdx: number
  ) => {
    const created = iso(mainCreated + 86_400_000 + calOrder.n++ * 1000)
    await calendarsBulk.add([
      calendar.id,
      orgId,
      calendar.name,
      calendar.color,
      calendar.ownerIdx === null ? "space" : "private",
      calendar.kind,
      calendar.kind === "holidays" ? arr(DEFAULT_HOLIDAY_CATEGORIES) : null,
      calendar.ownerIdx === null ? null : users[calendar.ownerIdx].id,
      users[creatorIdx].id,
      created,
      created,
    ])
  }
  for (let i = 0; i < SHARED_NAMES.length; i++) {
    // Calendars 1-4 are the ones the intern role reaches: keep them busy.
    const weight =
      i === 0 ? 2.5 : i >= 1 && i <= 4 ? 1.5 + rand() : 0.5 + rand() * 2
    const cal: Calendar = {
      id: uuid(),
      name: SHARED_NAMES[i],
      color: CALENDAR_COLORS[i % CALENDAR_COLORS.length],
      kind: "standard",
      ownerIdx: null,
      weight,
    }
    mainCalendars.push(cal)
    await addCalendar(mainId, cal, OWNER)
  }
  const PRIVATE_OWNERS = [OWNER, MEMBER, MEMBER, INTERN, 10, 11, 12, 13, 14]
  for (let i = 0; i < PRIVATE_NAMES.length; i++) {
    const cal: Calendar = {
      id: uuid(),
      name: PRIVATE_NAMES[i],
      color: CALENDAR_COLORS[(i + 3) % CALENDAR_COLORS.length],
      kind: "standard",
      ownerIdx: PRIVATE_OWNERS[i],
      weight: 0.25,
    }
    mainCalendars.push(cal)
    await addCalendar(mainId, cal, PRIVATE_OWNERS[i])
  }
  const holidaysCal: Calendar = {
    id: uuid(),
    name: HOLIDAYS_CALENDAR_NAME,
    color: HOLIDAYS_CALENDAR_COLOR,
    kind: "holidays",
    ownerIdx: null,
    weight: 0,
  }
  mainCalendars.push(holidaysCal)
  await addCalendar(mainId, holidaysCal, OWNER)
  await calendarsBulk.flush()

  // The restricted role reaches 4 shared calendars (2 write, 2 read) + holidays.
  await restrictionsBulk.add([internRole.id, mainId])
  const levels: [number, string][] = [
    [1, "write"],
    [2, "write"],
    [3, "read"],
    [4, "read"],
  ]
  for (const [idx, level] of levels) {
    await accessBulk.add([internRole.id, mainCalendars[idx].id, mainId, level])
  }
  await accessBulk.add([internRole.id, holidaysCal.id, mainId, "read"])

  // Hidden calendars.
  const sharedMain = mainCalendars.filter(
    (c) => c.ownerIdx === null && c.kind === "standard"
  )
  const prefSeen = new Set<string>()
  const addPref = async (calIdx: number, userIdx: number, hidden: boolean) => {
    const key = `${calIdx}:${userIdx}`
    if (prefSeen.has(key)) return
    prefSeen.add(key)
    await prefsBulk.add([
      sharedMain[calIdx].id,
      users[userIdx].id,
      bool(hidden),
    ])
  }
  await addPref(18, OWNER, true) // "Social"
  for (let u = 1; u < users.length; u++) {
    if (!chance(0.3)) continue
    const n = int(1, 3)
    for (let k = 0; k < n; k++)
      await addPref(int(5, sharedMain.length - 1), u, chance(0.9))
  }
  await prefsBulk.flush()
  const mainSpace: Space = {
    id: mainId,
    name: "Perf",
    slug: "perf",
    memberIdx: users.map((_, i) => i),
    calendars: mainCalendars,
  }

  // Two extra spaces, owned by the same person, with a few other members.
  const extraSpaces: Space[] = []
  for (const [name, slug] of [
    ["Perf Engenharia", "perf-eng"],
    ["Perf Operações", "perf-ops"],
  ] as const) {
    const id = uuid()
    const created = mainCreated + int(1, 30) * DAY
    await orgsBulk.add([id, name, slug, iso(created)])
    for (const def of DEFAULT_ROLES) {
      await rolesBulk.add([
        uuid(),
        id,
        def.key,
        JSON.stringify(def.permissions),
        iso(created),
        def.label,
      ])
    }
    const memberIdx = [OWNER]
    while (memberIdx.length < 11) {
      const u = int(3, users.length - 1)
      if (!memberIdx.includes(u)) memberIdx.push(u)
    }
    await membersBulk.add([uuid(), id, users[OWNER].id, "owner", iso(created)])
    for (const u of memberIdx.slice(1)) {
      await membersBulk.add([
        uuid(),
        id,
        users[u].id,
        chance(0.2) ? "admin" : "member",
        iso(created + int(0, 20) * DAY),
      ])
    }
    const calendars: Calendar[] = []
    for (let i = 0; i < 3; i++) {
      const cal: Calendar = {
        id: uuid(),
        name: SHARED_NAMES[i],
        color: CALENDAR_COLORS[i],
        kind: "standard",
        ownerIdx: null,
        weight: 1 + rand(),
      }
      calendars.push(cal)
      await addCalendar(id, cal, OWNER)
    }
    const priv: Calendar = {
      id: uuid(),
      name: "Pessoal",
      color: "lilac",
      kind: "standard",
      ownerIdx: OWNER,
      weight: 0.25,
    }
    calendars.push(priv)
    await addCalendar(id, priv, OWNER)
    const hol: Calendar = {
      id: uuid(),
      name: HOLIDAYS_CALENDAR_NAME,
      color: HOLIDAYS_CALENDAR_COLOR,
      kind: "holidays",
      ownerIdx: null,
      weight: 0,
    }
    calendars.push(hol)
    await addCalendar(id, hol, OWNER)
    extraSpaces.push({ id, name, slug, memberIdx, calendars })
  }
  for (const b of [
    orgsBulk,
    rolesBulk,
    membersBulk,
    calendarsBulk,
    restrictionsBulk,
    accessBulk,
    prefsBulk,
  ]) {
    await b.flush()
  }
  log("spaces, roles, members, calendars done")

  // ----------------------------------------------------------------- events
  const eventsBulk = new Bulk(sql, "events", [
    ["id", "text"],
    ["organization_id", "text"],
    ["calendar_id", "text"],
    ["title", "text"],
    ["description", "text"],
    ["all_day", "bool"],
    ["links", "textarr"],
    ["starts_at", "tstz"],
    ["ends_at", "tstz"],
    ["created_by", "text"],
    ["recurrence", "jsonb"],
    ["time_zone", "text"],
    ["recurrence_ends_at", "tstz"],
    ["exdates", "tstzarr"],
    ["series_id", "text"],
    ["original_start", "tstz"],
    ["created_at", "ts"],
    ["updated_at", "ts"],
  ])

  const DURATIONS = [15, 30, 30, 30, 45, 60, 60, 60, 60, 90, 120, 180]
  const HOURS = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19]
  const HOUR_WEIGHTS = [1, 3, 6, 8, 8, 5, 6, 8, 8, 6, 4, 2, 1]

  function userAt(space: Space, cal: Calendar) {
    if (cal.ownerIdx !== null) return cal.ownerIdx
    return pick(space.memberIdx)
  }

  async function genSingles(
    space: Space,
    total: number,
    hot: boolean,
    meta: EventMeta | null
  ) {
    const standard = space.calendars.filter((c) => c.kind === "standard")
    const calIdx = standard.map((c) => space.calendars.indexOf(c))
    const standardIdx = standard.map((_, i) => i)
    const weights = standard.map((c) => c.weight)
    const { days, counts } = planCounts(total, hot)
    let made = 0
    for (let d = 0; d < days.length; d++) {
      const day = days[d].t
      for (let k = 0; k < counts[d]; k++) {
        const pickedAt = weighted(standardIdx, weights)
        const cal = standard[pickedAt]
        const allDay = chance(0.08)
        let start: number
        let end: number
        if (allDay) {
          start = day
          end = day + weighted([1, 2, 3], [70, 20, 10]) * DAY
        } else {
          const hour = weighted(HOURS, HOUR_WEIGHTS)
          const minute = chance(0.9) ? pick([0, 15, 30, 45]) : int(0, 59)
          start = day + hour * HOUR + minute * MIN + SP_OFFSET
          end = start + pick(DURATIONS) * MIN
        }
        const creator = userAt(space, cal)
        const createdAt = Math.min(start, NOW) - int(1, 40 * 24) * HOUR
        const title = eventTitle()
        const id = uuid()
        await eventsBulk.add([
          id,
          space.id,
          cal.id,
          title,
          eventDescription(),
          bool(allDay),
          arr(eventLinks()),
          iso(start),
          iso(end),
          users[creator].id,
          null,
          null,
          null,
          "{}",
          null,
          null,
          iso(createdAt),
          iso(createdAt),
        ])
        made++
        if (meta) {
          meta.ids.push(id)
          meta.titles.push(title)
          meta.start.push(start)
          meta.end.push(end)
          meta.allDay.push(allDay)
          meta.cal.push(calIdx[pickedAt])
          meta.creator.push(creator)
          meta.createdAt.push(createdAt)
        }
      }
    }
    return made
  }

  const meta = emptyMeta()
  const mainSingles = await genSingles(mainSpace, MAIN_SINGLES, true, meta)
  await eventsBulk.flush()
  log(`main single events: ${mainSingles}`)

  // ----------------------------------------------------------------- series
  type SeriesMeta = {
    id: string
    title: string
    cal: number
    creator: number
    rule: RecurrenceRule
    start: Date
    end: Date
    allDay: boolean
    exdates: number[]
    createdAt: number
  }
  const seriesList: SeriesMeta[] = []
  const SERIES_TITLES = [
    "Daily do time",
    "Reunião semanal de alinhamento",
    "1:1 com {p}",
    "Planejamento mensal",
    "Aniversário de {p}",
    "Pagamento de fornecedores",
    "Retrospectiva quinzenal",
    "Reunião de status do projeto",
    "Almoço do time",
    "Fechamento financeiro",
    "Review de produto",
    "Treinamento semanal",
    "Plantão de suporte",
    "Reunião com cliente {p}",
  ]
  const sharedIdx = mainCalendars
    .map((c, i) => [c, i] as const)
    .filter(([c]) => c.ownerIdx === null && c.kind === "standard")
    .map(([, i]) => i)

  for (let s = 0; s < MAIN_SERIES; s++) {
    const freq = weighted(
      ["weekly", "monthly", "yearly", "daily"] as const,
      [60, 25, 8, 7]
    )
    const allDay = chance(
      freq === "yearly"
        ? 0.7
        : freq === "monthly"
          ? 0.35
          : freq === "daily"
            ? 0.05
            : 0.08
    )
    let day: number
    for (;;) {
      day = RANGE_START + int(0, 1795) * DAY
      const weekend = [0, 6].includes(new Date(day).getUTCDay())
      if (allDay || !weekend || freq === "monthly" || chance(0.1)) break
    }

    let start: number
    let end: number
    if (allDay) {
      start = day
      end = day + DAY
    } else {
      start =
        day +
        weighted(HOURS, HOUR_WEIGHTS) * HOUR +
        pick([0, 15, 30, 45]) * MIN +
        SP_OFFSET
      end = start + pick([30, 45, 60, 60, 90]) * MIN
    }

    const rule: Record<string, unknown> = {
      freq,
      interval:
        freq === "weekly"
          ? weighted([1, 2], [75, 25])
          : freq === "daily"
            ? weighted([1, 2], [90, 10])
            : 1,
    }
    if (freq === "weekly") {
      const n = weighted([1, 2, 3], [65, 25, 10])
      const set = new Set<Weekday>()
      while (set.size < n)
        set.add(weighted<Weekday>([1, 2, 3, 4, 5, 0, 6], [6, 6, 6, 6, 6, 1, 1]))
      rule.byWeekday = [...set].toSorted((a, b) => a - b)
    }
    if (freq === "monthly") {
      rule.monthly = chance(0.55)
        ? { kind: "day" }
        : { kind: "weekday", nth: pick([1, 2, 3, 4, -1] as const) }
    }
    const endsKind = weighted(
      ["never", "until", "count"] as const,
      [40, 30, 30]
    )
    if (endsKind === "never") rule.ends = { kind: "never" }
    else if (endsKind === "until") {
      const span =
        freq === "yearly"
          ? int(400, 2200)
          : freq === "monthly"
            ? int(90, 900)
            : int(30, 800)
      rule.ends = { kind: "until", date: dayString(start + span * DAY) }
    } else {
      const count =
        freq === "daily"
          ? int(5, 90)
          : freq === "weekly"
            ? int(4, 104)
            : freq === "monthly"
              ? int(3, 36)
              : int(2, 8)
      rule.ends = { kind: "count", count }
    }
    const parsed = recurrenceRuleSchema.safeParse(rule)
    if (!parsed.success)
      throw new Error(
        `Invalid seeded rule ${json(rule)}: ${parsed.error.message}`
      )
    const valid = parsed.data

    let columns = resolveSeriesColumns(
      { allDay, startsAt: new Date(start), endsAt: new Date(end) },
      valid,
      allDay ? null : ZONE
    )
    if (!columns.ok) {
      end = allDay ? start + DAY : start + 30 * MIN
      columns = resolveSeriesColumns(
        { allDay, startsAt: new Date(start), endsAt: new Date(end) },
        valid,
        allDay ? null : ZONE
      )
    }
    if (!columns.ok)
      throw new Error(`Series ${json(valid)} rejected: ${columns.reason}`)

    // Cancel a few real occurrences.
    const input = {
      rule: valid,
      start: new Date(start),
      end: new Date(end),
      allDay,
      timeZone: columns.timeZone,
    }
    const exdates: number[] = []
    if (chance(0.25)) {
      const occ = expandSeries(
        input,
        { from: new Date(start), to: new Date(start + 400 * DAY) },
        { limit: 40 }
      )
      const n = Math.min(int(1, 4), Math.max(0, occ.length - 1))
      const chosen = new Set<number>()
      while (chosen.size < n) chosen.add(int(1, occ.length - 1))
      for (const i of chosen) exdates.push(occ[i].start.getTime())
    }

    const calI = chance(0.95)
      ? pick(sharedIdx)
      : pick(
          mainCalendars
            .map((c, i) => [c, i] as const)
            .filter(([c]) => c.ownerIdx !== null)
            .map(([, i]) => i)
        )
    const cal = mainCalendars[calI]
    const creator = userAt(mainSpace, cal)
    const titleTpl = pick(SERIES_TITLES)
    const title = titleTpl.replace("{p}", pick(FIRST_NAMES))
    const createdAt = Math.min(start, NOW) - int(1, 20) * DAY
    const id = uuid()
    seriesList.push({
      id,
      title,
      cal: calI,
      creator,
      rule: valid,
      start: input.start,
      end: input.end,
      allDay,
      exdates,
      createdAt,
    })
    await eventsBulk.add([
      id,
      mainId,
      cal.id,
      title,
      eventDescription(),
      bool(allDay),
      arr(eventLinks()),
      iso(start),
      iso(end),
      users[creator].id,
      json(valid),
      columns.timeZone,
      columns.recurrenceEndsAt ? columns.recurrenceEndsAt.toISOString() : null,
      exdates.length === 0 ? "{}" : arr(exdates.map(iso)),
      null,
      null,
      iso(createdAt),
      iso(createdAt),
    ])
  }
  await eventsBulk.flush()
  log(`series masters: ${seriesList.length}`)

  // -------------------------------------------------------------- overrides
  const usedOverride = new Set<string>()
  let overrides = 0
  let attempts = 0
  while (overrides < MAIN_OVERRIDES && attempts < MAIN_OVERRIDES * 20) {
    attempts++
    const idx = int(0, seriesList.length - 1)
    const s = seriesList[idx]
    const input = {
      rule: s.rule,
      start: s.start,
      end: s.end,
      allDay: s.allDay,
      timeZone: s.allDay ? null : ZONE,
    }
    const recent = chance(0.5)
    const from = recent
      ? Math.max(s.start.getTime(), Date.UTC(2026, 8, 1))
      : s.start.getTime()
    const to = recent ? Date.UTC(2027, 2, 1) : s.start.getTime() + 500 * DAY
    if (to <= from) continue
    const occurrences: Occurrence[] = expandSeries(
      input,
      { from: new Date(from), to: new Date(to) },
      { limit: 60 }
    )
    if (occurrences.length === 0) continue
    const occ = pick(occurrences)
    const key = `${idx}:${occ.start.getTime()}`
    if (usedOverride.has(key) || s.exdates.includes(occ.start.getTime()))
      continue
    usedOverride.add(key)

    const duration = s.end.getTime() - s.start.getTime()
    let start = occ.start.getTime()
    let end = start + duration
    if (s.allDay) {
      if (chance(0.3)) {
        start += DAY
        end += DAY
      }
    } else if (chance(0.6)) {
      const shift = pick([-30, 30, 60, 90, -60, 24 * 60]) * MIN
      start += shift
      end = start + duration + (chance(0.3) ? 30 * MIN : 0)
    }
    const cal = mainCalendars[s.cal]
    const createdAt = Math.min(start, NOW) - int(1, 10) * DAY
    await eventsBulk.add([
      uuid(),
      mainId,
      cal.id,
      chance(0.5) ? `${s.title} (ajustada)` : eventTitle(),
      eventDescription(),
      bool(s.allDay),
      arr(eventLinks()),
      iso(start),
      iso(end),
      users[s.creator].id,
      null,
      null,
      null,
      "{}",
      s.id,
      iso(occ.start.getTime()),
      iso(createdAt),
      iso(createdAt),
    ])
    overrides++
  }
  await eventsBulk.flush()
  log(`series overrides: ${overrides}`)

  // ------------------------------------------------------- extra space events
  for (const space of extraSpaces) {
    await genSingles(space, EXTRA_SPACE_EVENTS, true, null)
  }
  await eventsBulk.flush()
  log("extra spaces' events done")

  // --------------------------------------------------------------- activity
  const activityBulk = new Bulk(sql, "event_activity", [
    ["id", "text"],
    ["organization_id", "text"],
    ["event_id", "text"],
    ["actor_id", "text"],
    ["action", "text"],
    ["scope", "text"],
    ["occurrence", "tstz"],
    ["details", "jsonb"],
    ["created_at", "tstz"],
    ["updated_at", "tstz"],
  ])
  const calRef = (i: number) => mainCalendars[i].id

  function updateChange(i: number) {
    const r = rand()
    if (r < 0.4) {
      const from = meta.titles[i]
      return {
        field: "title",
        from,
        to: chance(0.5) ? `${from} (v2)` : eventTitle(),
      }
    }
    if (r < 0.65) {
      const allDay = meta.allDay[i]
      const from = {
        allDay,
        startsAt: iso(meta.start[i]),
        endsAt: iso(meta.end[i]),
      }
      const shift = pick([30, 60, 90, -30, DAY / MIN]) * MIN
      return {
        field: "time",
        from,
        to: {
          allDay,
          startsAt: iso(meta.start[i] + shift),
          endsAt: iso(meta.end[i] + shift),
        },
      }
    }
    if (r < 0.8)
      return {
        field: "description",
        from: eventDescription(),
        to: eventDescription(),
      }
    if (r < 0.92) return { field: "links", from: [], to: eventLinks() }
    return {
      field: "calendar",
      from: calRef(meta.cal[i]),
      to: calRef(pick(sharedIdx)),
    }
  }

  let activityRows = 0
  const addActivity = async (
    orgId: string,
    eventId: string,
    actor: number,
    action: string,
    at: number,
    details: unknown,
    scope: string | null = null,
    occurrence: number | null = null
  ) => {
    activityRows++
    await activityBulk.add([
      uuid(),
      orgId,
      eventId,
      users[actor].id,
      action,
      scope,
      occurrence === null ? null : iso(occurrence),
      json(details),
      iso(at),
      iso(at),
    ])
  }

  // Three events with very long histories (the cap is 200 entries) that the
  // intern can see as well: they live in calendars 1..4.
  const hotIndexes: number[] = []
  for (let i = 0; i < meta.ids.length && hotIndexes.length < 3; i++) {
    if (
      meta.cal[i] >= 1 &&
      meta.cal[i] <= 4 &&
      meta.start[i] > NOW - 20 * DAY &&
      meta.start[i] < NOW + 20 * DAY &&
      !meta.allDay[i]
    ) {
      hotIndexes.push(i)
      i += 1500
    }
  }
  const hot = new Set(hotIndexes)

  // ~4.3 entries per edited event; CREATED_ONLY events only have their "created".
  const p = Math.max(
    0,
    (MAIN_ACTIVITY_TARGET - CREATED_ONLY - 5_000) / (MAIN_SINGLES * 4.33)
  )
  for (let i = 0; i < meta.ids.length; i++) {
    const r = rand()
    const edited = hot.has(i) || r < p
    const createdOnly = !edited && r < p + CREATED_ONLY / MAIN_SINGLES
    if (!edited && !createdOnly) continue
    const eventId = meta.ids[i]
    const calId = calRef(meta.cal[i])
    const calendars = { from: calId, to: calId }
    let at = meta.createdAt[i]
    await addActivity(mainId, eventId, meta.creator[i], "created", at, {
      calendars,
    })
    if (!edited) continue
    const updates = hot.has(i)
      ? 150
      : weighted([1, 2, 3, 4, 5, 6, 8], [10, 25, 25, 20, 10, 6, 4])
    for (let k = 0; k < updates; k++) {
      at = Math.min(NOW, at + int(5, 60 * 24 * 20) * MIN)
      const changes = [updateChange(i)]
      if (chance(0.2)) changes.push(updateChange(i))
      await addActivity(
        mainId,
        eventId,
        pick(mainSpace.memberIdx),
        "updated",
        at,
        { calendars, changes }
      )
    }
  }
  // History of the series masters (rule edits, one occurrence at a time).
  for (let s = 0; s < Math.min(1500, seriesList.length); s++) {
    const series = seriesList[s]
    const calId = calRef(series.cal)
    const calendars = { from: calId, to: calId }
    let at = series.createdAt
    await addActivity(mainId, series.id, series.creator, "created", at, {
      calendars,
    })
    for (let k = 0; k < int(1, 4); k++) {
      at = Math.min(NOW, at + int(10, 60 * 24 * 60) * MIN)
      const scope = pick(["this", "following", "all"] as const)
      const occurrence = series.start.getTime() + int(1, 20) * DAY
      const changes =
        scope === "all"
          ? [
              {
                field: "recurrence",
                from: series.rule,
                to: { ...series.rule, interval: series.rule.interval },
                fromAnchor: iso(series.start.getTime()),
                toAnchor: iso(series.start.getTime()),
              },
            ]
          : [
              {
                field: "title",
                from: series.title,
                to: `${series.title} (ajustada)`,
              },
            ]
      await addActivity(
        mainId,
        series.id,
        pick(mainSpace.memberIdx),
        "updated",
        at,
        { calendars, changes, allDay: series.allDay },
        scope,
        occurrence
      )
    }
  }
  await activityBulk.flush()
  log(`event_activity: ${activityRows}`)

  // ------------------------------------------------------------------ audit
  const auditBulk = new Bulk(sql, "audit_log", [
    ["id", "text"],
    ["organization_id", "text"],
    ["actor_id", "text"],
    ["actor_name", "text"],
    ["action", "text"],
    ["target_id", "text"],
    ["target_label", "text"],
    ["calendar_ids", "textarr"],
    ["private_owner_ids", "textarr"],
    ["details", "jsonb"],
    ["created_at", "tstz"],
  ])
  // Flushed by hand, right after the entries they belong to (foreign key).
  const snapshotBulk = new Bulk(
    sql,
    "audit_snapshot",
    [
      ["audit_id", "text"],
      ["before", "jsonb"],
      ["after", "jsonb"],
    ],
    Number.POSITIVE_INFINITY
  )
  const AUDIT_ACTIONS = [
    "event.create",
    "event.update",
    "event.delete",
    "event.restore",
    "calendar.create",
    "calendar.update",
    "calendar.delete",
    "holidays.update",
    "space.update",
    "member.join",
    "member.leave",
    "member.update",
    "member.remove",
    "invitation.create",
    "invitation.resend",
    "invitation.cancel",
    "role.create",
    "role.update",
    "role.delete",
  ]
  const AUDIT_WEIGHTS = [
    35, 33, 10, 1, 1, 3, 0.5, 0.3, 1, 3, 1, 2, 1, 3, 1, 1, 0.3, 1, 0.2,
  ]

  const calRefOf = (space: Space, c: Calendar) => ({
    id: c.id,
    name: c.name,
    color: c.color,
  })
  const roleRef = (key: string) =>
    key === "owner"
      ? { key, label: "Dono" }
      : key === "admin"
        ? { key, label: "Administrador" }
        : key === "member"
          ? { key, label: "Membro" }
          : { key, label: internRole.label }

  async function genAudit(
    space: Space,
    total: number,
    eventMeta: EventMeta | null
  ) {
    const standard = space.calendars.filter((c) => c.kind === "standard")
    const span = NOW - RANGE_START
    for (let n = 0; n < total; n++) {
      const action = weighted(AUDIT_ACTIONS, AUDIT_WEIGHTS)
      // Skewed to recent: busier spaces log more as time goes by.
      const at = RANGE_START + Math.floor(span * (1 - Math.pow(rand(), 1.7)))
      const actorIdx = pick(space.memberIdx)
      const actor = users[actorIdx]
      const id = uuid()
      let targetId: string | null = null
      let targetLabel: string | null = null
      let calendarIds: string[] = []
      let privateOwners: string[] = []
      let details: Record<string, unknown> = {}
      let before: unknown = null
      let after: unknown = null

      if (action.startsWith("event.")) {
        let cal: Calendar
        if (eventMeta) {
          const e = int(0, eventMeta.ids.length - 1)
          targetId = eventMeta.ids[e]!
          targetLabel = eventMeta.titles[e]!
          cal = space.calendars[eventMeta.cal[e]]!
          const record = {
            id: targetId,
            calendarId: cal.id,
            title: targetLabel,
            allDay: eventMeta.allDay[e],
            startsAt: iso(eventMeta.start[e]),
            endsAt: iso(eventMeta.end[e]),
            createdBy: users[eventMeta.creator[e]].id,
            createdAt: iso(eventMeta.createdAt[e]),
          }
          if (action === "event.create" && chance(0.5)) after = record
          else if (action === "event.delete") before = record
          else if (action === "event.update" && chance(0.4)) {
            before = { title: targetLabel }
            after = { title: `${targetLabel} (v2)` }
          }
        } else {
          cal = pick(standard)
          targetId = uuid()
          targetLabel = eventTitle()
        }
        if (cal.ownerIdx !== null) privateOwners = [users[cal.ownerIdx].id]
        else calendarIds = [cal.id]
        details = { calendar: calRefOf(space, cal) }
        if (action === "event.update") {
          const changes: {
            field: string
            from?: string | null
            to?: string
          }[] = [
            { field: "title", from: targetLabel, to: `${targetLabel} (v2)` },
          ]
          if (chance(0.3)) changes.push({ field: "description" })
          details.changes = changes
        }
        if (chance(0.05)) {
          details.scope = pick(["this", "following", "all"] as const)
          details.occurrence = { start: iso(at), allDay: false }
        }
      } else if (
        action.startsWith("calendar.") ||
        action === "holidays.update"
      ) {
        const cal = pick(standard)
        targetId = cal.id
        targetLabel = cal.name
        if (cal.ownerIdx !== null) privateOwners = [users[cal.ownerIdx].id]
        else calendarIds = [cal.id]
        details = { calendar: calRefOf(space, cal) }
        if (action === "calendar.update")
          details.changes = [
            { field: "name", from: cal.name, to: `${cal.name} 2` },
          ]
        if (action === "holidays.update") {
          details.changes = [
            {
              field: "holidays",
              from: { enabled: true, categories: ["national"] },
              to: { enabled: true, categories: ["national", "optional"] },
            },
          ]
        }
      } else if (action.startsWith("member.")) {
        const target = users[pick(space.memberIdx)]
        targetId = target.id
        targetLabel = target.name
        details = { role: roleRef("member") }
        if (action === "member.update") {
          details.changes = [
            { field: "role", from: "Membro", to: "Administrador" },
          ]
        }
      } else if (action.startsWith("invitation.")) {
        targetId = uuid()
        targetLabel = `convite${int(1, 9999)}@exemplo.com`
        details = { email: targetLabel, role: roleRef("member") }
      } else if (action.startsWith("role.")) {
        targetId = uuid()
        targetLabel = pick([
          "Gerente",
          "Financeiro",
          "Comercial",
          "Editor",
          "Leitor",
        ])
        details = {
          role: {
            key: `${targetLabel.toLowerCase()}-x1y2z3`,
            label: targetLabel,
          },
        }
        if (action === "role.update") {
          details.changes = [
            {
              field: "permissions",
              added: ["calendar.create"],
              removed: ["event.delete"],
            },
          ]
        }
      } else {
        targetId = space.id
        targetLabel = space.name
        details = {
          changes: [{ field: "name", from: space.name, to: `${space.name} ` }],
        }
      }

      await auditBulk.add([
        id,
        space.id,
        actor.id,
        actor.name,
        action,
        targetId,
        targetLabel,
        arr(calendarIds),
        arr(privateOwners),
        json(details),
        iso(at),
      ])
      if (before !== null || after !== null) {
        await snapshotBulk.add([
          id,
          before === null ? null : json(before),
          after === null ? null : json(after),
        ])
      }
      if (n % BATCH === BATCH - 1) {
        await auditBulk.flush()
        await snapshotBulk.flush()
      }
    }
    await auditBulk.flush()
    await snapshotBulk.flush()
  }
  await genAudit(mainSpace, MAIN_AUDIT, meta)
  for (const space of extraSpaces)
    await genAudit(space, EXTRA_SPACE_AUDIT, null)
  log(`audit_log: ${auditBulk.total}, audit_snapshot: ${snapshotBulk.total}`)

  // ---------------------------------------------------------------- finish
  log("vacuum analyze")
  await sql.unsafe("vacuum analyze")

  const tables = [
    "users",
    "organizations",
    "organization_roles",
    "members",
    "calendars",
    "role_calendar_restrictions",
    "role_calendar_access",
    "calendar_preferences",
    "events",
    "event_activity",
    "audit_log",
    "audit_snapshot",
  ]
  console.log("\nRow counts")
  for (const table of tables) {
    const [row] = await sql.unsafe(`select count(*)::int as n from ${table}`)
    console.log(`  ${table.padEnd(28)} ${String(row.n).padStart(9)}`)
  }
  const detail = await sql.unsafe(`
    select
      count(*) filter (where recurrence is not null and organization_id = '${mainId}')::int as series,
      count(*) filter (where series_id is not null)::int as overrides,
      count(*) filter (where organization_id = '${mainId}' and recurrence is null and series_id is null)::int as main_singles,
      count(*) filter (where organization_id <> '${mainId}')::int as extra_space_events
    from events`)
  console.log("\nEvents breakdown", detail[0])
  const dec = await sql.unsafe(`
    select min(n)::int as min, max(n)::int as max, round(avg(n))::int as avg from (
      select count(*) n from events
      where organization_id = '${mainId}' and recurrence is null and series_id is null
        and starts_at >= '2026-12-01' and starts_at < '2027-01-01'
      group by (starts_at at time zone 'America/Sao_Paulo')::date) t`)
  console.log("Single events per day in Dec 2026 (min/avg/max)", dec[0])
  const week = await sql.unsafe(`
    select count(*)::int as n from events
    where organization_id = '${mainId}' and recurrence is null
      and starts_at >= '2026-12-07T03:00:00Z' and starts_at < '2026-12-14T03:00:00Z'`)
  console.log("Single events in the week of 2026-12-07", week[0])
  const [size] = await sql.unsafe(
    `select pg_size_pretty(pg_database_size('${PERF_DB_NAME}')) as size`
  )
  console.log("Database size", size.size)
  console.log(
    `\nSeed finished in ${((performance.now() - started) / 1000).toFixed(1)}s`
  )
  await sql.end()
}

await main()
