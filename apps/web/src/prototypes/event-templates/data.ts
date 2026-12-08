import type { CalendarColor } from "api/calendar-shared"

import type { Calendar } from "@/lib/calendar/types"

import type { Template } from "./model"

export type DataSet = "demo" | "worst" | "none" | "basic"

export type ProtoEvent = {
  id: string
  title: string
  calendar: Calendar
  /** 0 = Monday. */
  day: number
  /** Minutes since midnight. */
  from: number
  to: number
  /** What the event saved (empty lines already left out); read-only peek. */
  description?: string
}

export type ProtoData = {
  spaceName: string
  calendars: Calendar[]
  templates: Template[]
  events: ProtoEvent[]
  /** Whether the viewer may create, edit and delete templates. */
  canManage: boolean
  /** Where a new event goes when nothing else decides. */
  defaultCalendarId: string
}

/** The fake week: Monday 7 to Friday 11 December 2026. */
export const WEEK_START = new Date(2026, 11, 7)
export const WEEK_DAYS = 5
export const GRID_START_HOUR = 7
export const GRID_END_HOUR = 20

function calendar(
  id: string,
  name: string,
  color: CalendarColor,
  options: { readOnly?: boolean; private?: boolean } = {}
): Calendar {
  return {
    id,
    name,
    color,
    visibility: options.private ? "private" : "space",
    kind: "standard",
    isMine: true,
    hidden: false,
    canEdit: !options.readOnly,
    canDelete: !options.readOnly,
    access: options.readOnly ? "read" : "write",
  }
}

function t(
  id: string,
  name: string,
  calendarId: string,
  title: string,
  description: string,
  usageCount: number
): Template {
  return { id, name, calendarId, title, description, usageCount }
}

function at(time: string) {
  const [hours = 0, minutes = 0] = time.split(":").map(Number)
  return hours * 60 + minutes
}

function event(
  id: string,
  title: string,
  cal: Calendar,
  day: number,
  from: string,
  to: string
): ProtoEvent {
  return { id, title, calendar: cal, day, from: at(from), to: at(to) }
}

function office() {
  const hearings = calendar("c-aud", "Audiências", "amber")
  const clients = calendar("c-cli", "Clientes", "teal")
  const internal = calendar("c-int", "Interno", "lilac")
  const deadlines = calendar("c-pra", "Prazos", "rose")
  const calendars = [hearings, clients, internal, deadlines]
  const templates = [
    t(
      "t1",
      "Audiência",
      hearings.id,
      "Audiência — {Cliente}",
      "Processo nº {Nº do processo}\nVara: {Vara}\nLevar procuração e documentos de {Cliente}.\nPartes:\n- {Parte}",
      42
    ),
    t(
      "t8",
      "Reunião de equipe",
      internal.id,
      "Reunião de equipe — {Projeto}",
      "Pauta: {Pauta}\nMembros:\n• {Membro}\nAções:\n1. {Ação}",
      44
    ),
    t(
      "t2",
      "Reunião com cliente",
      clients.id,
      "Reunião — {Cliente}",
      "Pauta: {Assunto}\nEnviar a ata para {Cliente} no mesmo dia.",
      37
    ),
    t(
      "t3",
      "Prazo",
      deadlines.id,
      "Prazo: {Peça} ({Nº do processo})",
      "Protocolar até o fim do expediente.\nResponsável: {Responsável}",
      29
    ),
    t(
      "t4",
      "Despacho com juiz",
      hearings.id,
      "Despacho — {Juiz(a)} / {Vara}",
      "Processo nº {Nº do processo}\nLevar memoriais impressos.",
      14
    ),
    t(
      "t5",
      "1:1 semanal",
      internal.id,
      "1:1 semanal",
      "Pontos da semana, bloqueios e próximos passos.",
      11
    ),
    t(
      "t6",
      "Consulta inicial",
      clients.id,
      "Consulta inicial — {Cliente}",
      "Área: {Área do direito}\nIndicação: {Quem indicou}",
      8
    ),
    t(
      "t7",
      "Perícia",
      hearings.id,
      "Perícia — {Perito} ({Nº do processo})",
      "Local: {Local}\nAcompanhar com o assistente técnico.",
      3
    ),
  ]
  const events = [
    event("e1", "Audiência — Souza Lima", hearings, 0, "09:30", "11:00"),
    event("e2", "1:1 semanal", internal, 0, "14:00", "14:45"),
    event("e3", "Reunião — Clínica Aurora", clients, 1, "10:00", "11:00"),
    event(
      "e4",
      "Prazo: Contestação (0001234-56)",
      deadlines,
      1,
      "16:00",
      "17:00"
    ),
    event("e5", "Consulta inicial — Paula Reis", clients, 2, "09:00", "10:00"),
    event("e6", "Despacho — Dra. Helena", hearings, 2, "15:00", "16:00"),
    event("e7", "Perícia — Dr. Tavares", hearings, 3, "13:30", "15:30"),
    event("e8", "Reunião interna", internal, 4, "11:00", "12:00"),
  ]
  return { calendars, templates, events, defaultCalendarId: clients.id }
}

const LONG_FIELD = "Nome completo do representante legal da empresa"

function worst(): ProtoData {
  const calendars = [
    calendar("w0", "Audiências", "amber"),
    calendar(
      "w1",
      "Clientes estratégicos (contas enterprise e grandes escritórios parceiros)",
      "teal"
    ),
    calendar("w2", "Interno", "lilac"),
    calendar("w3", "Prazos", "rose", { readOnly: true }),
    calendar("w4", "Só eu", "stone", { private: true }),
  ]
  const writable = calendars.filter((item) => item.access === "write")
  const templates: Template[] = [
    t(
      "w-lists",
      "Três listas com nomes longos",
      "w2",
      "Ata — {Representante legal da contratante}",
      "Participantes presentes na reunião:\n• {Participante com nome bastante comprido}\nDecisões tomadas:\n1. {Decisão aprovada pelo comitê gestor}\nPendências:\n- {Pendência com responsável e prazo}",
      100
    ),
    t(
      "w-name",
      "Modelo com um nome absurdamente longo para ver como a faixa, a lista e a pílula se comportam quando ninguém colabora com o design",
      "w1",
      "Reunião — {Cliente}",
      "Pauta: {Assunto}",
      90
    ),
    t(
      "w-fields",
      "Oito campos no título",
      "w0",
      "{Cliente} × {Parte contrária} — {Vara} / {Comarca} — {Tipo} nº {Nº do processo} ({Juiz(a)}, {Fase})",
      "Resumo: {Cliente} contra {Parte contrária}.",
      80
    ),
    t(
      "w-long-field",
      "Campo com nome de 40 caracteres",
      "w1",
      `Procuração — {${LONG_FIELD.slice(0, 40)}}`,
      `Representante: {${LONG_FIELD.slice(0, 40)}}`,
      70
    ),
    t(
      "w-unavailable",
      "Prazo (calendário só leitura)",
      "w3",
      "Prazo: {Peça} ({Nº do processo})",
      "Protocolar até o fim do expediente.",
      60
    ),
    t(
      "w-emoji",
      "🎉 Comemoração do cliente",
      "w1",
      "🎉 Comemoração — {Cliente} 🥂",
      "Reservar mesa para {Nº de pessoas} pessoas.",
      50
    ),
    t(
      "w-arabic",
      "اجتماع مع العميل",
      "w1",
      "اجتماع — {العميل}",
      "الموضوع: {الموضوع}",
      48
    ),
    t(
      "w-cjk",
      "クライアント会議",
      "w1",
      "会議 — {顧客名} 様",
      "議題: {議題}",
      46
    ),
    t(
      "w-long-desc",
      "Descrição de 2000 caracteres",
      "w2",
      "Relatório — {Cliente}",
      `${"Linha de descrição longa para testar rolagem e quebra de linha do campo. ".repeat(27).slice(0, 1960)}\n{Fecho} 📎`,
      44
    ),
    t("w-nofields", "Sem campos", "w2", "Almoço do escritório", "", 40),
  ]
  for (let index = templates.length; index < 45; index++) {
    const cal = writable[index % writable.length] ?? writable[0]
    templates.push(
      t(
        `w${index}`,
        `Modelo ${index + 1}${index % 3 === 0 ? " — acompanhamento de processo" : ""}`,
        cal?.id ?? "w0",
        index % 4 === 0 ? `Item ${index + 1}` : `Item ${index + 1} — {Cliente}`,
        index % 5 === 0 ? "" : "Detalhes: {Detalhes}",
        Math.max(0, 40 - index)
      )
    )
  }
  return {
    spaceName: "Muller & Associados Advogados e Consultores",
    calendars,
    templates,
    events: [
      event(
        "we1",
        "Audiência de instrução e julgamento — Reclamação trabalhista",
        calendars[0],
        0,
        "09:00",
        "10:30"
      ),
      event("we2", "🎉 Comemoração", calendars[1], 1, "11:00", "12:00"),
      event("we3", "会議 — 株式会社", calendars[1], 2, "14:00", "15:00"),
    ],
    canManage: true,
    defaultCalendarId: "w2",
  }
}

export function loadData(set: DataSet): ProtoData {
  if (set === "worst") return worst()
  const base = { spaceName: "Muller Advocacia", ...office() }
  if (set === "none") return { ...base, templates: [], canManage: true }
  return { ...base, canManage: set === "demo" }
}

export function writableCalendars(calendars: readonly Calendar[]) {
  return calendars.filter((item) => item.access === "write")
}
