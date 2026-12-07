import type { CalendarColor } from "api/calendar-shared"

import type { Calendar, VisibleEvent } from "@/lib/calendar/types"

export type DataSet = "demo" | "worst" | "restricted"

export type ProtoData = {
  calendars: Calendar[]
  events: VisibleEvent[]
  /** Whether I can create an event in at least one calendar (Duplicar). */
  canCreate: boolean
}

/** The fake week: Monday 7 to Friday 11 December 2026. */
export const WEEK_START = new Date(2026, 11, 7)
export const WEEK_DAYS = 5
export const GRID_START_HOUR = 8
export const GRID_END_HOUR = 18

const COLORS: CalendarColor[] = [
  "blue",
  "teal",
  "green",
  "amber",
  "orange",
  "rose",
  "lilac",
  "stone",
]

type CalendarInit = {
  id: string
  name: string
  color: CalendarColor
  private?: boolean
  readOnly?: boolean
}

function makeCalendar(init: CalendarInit): Calendar {
  return {
    id: init.id,
    name: init.name,
    color: init.color,
    visibility: init.private ? "private" : "space",
    kind: "standard",
    isMine: true,
    hidden: false,
    canEdit: !init.readOnly,
    canDelete: !init.readOnly,
    access: init.readOnly ? "read" : "write",
  }
}

type EventInit = {
  id: string
  calendar: Calendar
  title: string
  /** 0 = Monday. */
  day: number
  /** "HH:MM"; omit both for an all-day event. */
  from?: string
  to?: string
  links?: string[]
  repeats?: boolean
  /** Defaults to what the calendar allows. */
  canEdit?: boolean
  canDelete?: boolean
}

function at(day: number, time: string) {
  const [hours = 0, minutes = 0] = time.split(":").map(Number)
  return new Date(
    WEEK_START.getFullYear(),
    WEEK_START.getMonth(),
    WEEK_START.getDate() + day,
    hours,
    minutes
  )
}

function makeEvent(init: EventInit): VisibleEvent {
  const { from, to } = init
  const allDay = from === undefined || to === undefined
  const start = at(init.day, allDay ? "00:00" : from)
  const end = allDay ? at(init.day + 1, "00:00") : at(init.day, to)
  return {
    id: init.id,
    eventId: init.id,
    calendarId: init.calendar.id,
    calendar: init.calendar,
    title: init.title,
    description: null,
    allDay,
    links: init.links ?? [],
    start,
    end,
    createdBy: { id: "u1", name: "Marina Alves" },
    canEdit: init.canEdit ?? init.calendar.canEdit,
    canDelete: init.canDelete ?? init.calendar.canDelete,
    series: init.repeats
      ? {
          id: `${init.id}-series`,
          rule: { freq: "weekly", interval: 1, ends: { kind: "never" } },
          timeZone: null,
          occurrence: start,
          isFirst: false,
          isOverride: false,
        }
      : null,
  }
}

function demo(): ProtoData {
  const team = makeCalendar({ id: "c1", name: "Equipe", color: "blue" })
  const product = makeCalendar({ id: "c2", name: "Produto", color: "teal" })
  const clients = makeCalendar({ id: "c3", name: "Clientes", color: "amber" })
  const mine = makeCalendar({
    id: "c4",
    name: "Só eu",
    color: "lilac",
    private: true,
  })
  return {
    canCreate: true,
    calendars: [team, product, clients, mine],
    events: [
      makeEvent({
        id: "e1",
        calendar: team,
        title: "Planejamento semanal",
        day: 0,
        from: "10:00",
        to: "11:00",
        links: ["https://meet.google.com/abc-defg-hij"],
        repeats: true,
      }),
      makeEvent({
        id: "e2",
        calendar: product,
        title: "Revisão do roadmap",
        day: 1,
        from: "14:00",
        to: "15:30",
        links: ["https://meet.google.com/kqz-mnop-wxy"],
      }),
      makeEvent({
        id: "e3",
        calendar: clients,
        title: "Café com Ana",
        day: 2,
        from: "09:00",
        to: "09:30",
      }),
      makeEvent({
        id: "e4",
        calendar: team,
        title: "Retiro do time",
        day: 2,
      }),
      makeEvent({
        id: "e5",
        calendar: mine,
        title: "Consulta médica",
        day: 3,
        from: "11:00",
        to: "12:30",
      }),
      makeEvent({
        id: "e6",
        calendar: clients,
        title: "Apresentação ao cliente",
        day: 3,
        from: "15:00",
        to: "16:00",
        links: ["https://zoom.us/j/81234567890"],
      }),
      makeEvent({
        id: "e7",
        calendar: product,
        title: "Retrospectiva",
        day: 4,
        from: "16:00",
        to: "17:00",
        repeats: true,
      }),
      makeEvent({
        id: "e8",
        calendar: team,
        title: "Entrevista de design",
        day: 1,
        from: "09:30",
        to: "10:30",
      }),
    ],
  }
}

const LONG_NAMES = [
  "Calendário compartilhado da diretoria de operações e novos negócios da América Latina",
  "Equipe",
  "Produto e design — roadmap trimestral",
  "Clientes estratégicos (contas enterprise)",
  "Só eu",
  "Marketing de performance e aquisição de usuários",
  "Financeiro",
  "Suporte nível 2",
  "Engenharia de plataforma e confiabilidade",
  "Recursos humanos e cultura",
  "Jurídico",
  "Parcerias",
  "Conteúdo editorial e redes sociais",
  "Eventos presenciais e viagens corporativas da diretoria",
  "Pesquisa com usuários",
  "Treinamentos internos",
  "Plantão de segurança da informação",
  "Aniversários",
]

function worst(): ProtoData {
  const calendars = LONG_NAMES.map((name, index) =>
    makeCalendar({
      id: `w${index}`,
      name,
      color: COLORS[index % COLORS.length],
      private: name === "Só eu",
    })
  )
  const first = calendars[0]
  const second = calendars[1]
  const third = calendars[2]
  const fourth = calendars[3]
  const mine = calendars[4]
  return {
    canCreate: true,
    calendars,
    events: [
      makeEvent({
        id: "w1",
        calendar: first,
        title:
          "Reuniãodealinhamentoestratégicotrimestraldoplanejamentofinanceiroglobal2027-Q1",
        day: 0,
        from: "09:00",
        to: "10:30",
        links: ["https://meet.google.com/abc-defg-hij"],
        repeats: true,
      }),
      makeEvent({
        id: "w2",
        calendar: second,
        title: "🎉 会議 — اجتماع الفريق 🚀 Приветствие",
        day: 1,
        from: "11:00",
        to: "12:00",
      }),
      makeEvent({
        id: "w3",
        calendar: third,
        title:
          "Workshop com três links: pauta, gravação anterior e documento de apoio",
        day: 2,
        from: "13:00",
        to: "15:00",
        links: [
          "https://meet.google.com/kqz-mnop-wxy",
          "https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/edit",
          "https://www.notion.so/equipe/Pauta-da-reuniao-de-planejamento-0123456789abcdef",
        ],
      }),
      makeEvent({
        id: "w4",
        calendar: fourth,
        title: "Participantes: Maria-Fernanda-Albuquerque-de-Souza-Pereira",
        day: 3,
        from: "09:00",
        to: "09:30",
      }),
      makeEvent({
        id: "w5",
        calendar: mine,
        title: "Almoço longo com a família toda no restaurante novo",
        day: 3,
        from: "12:00",
        to: "14:00",
      }),
      makeEvent({
        id: "w6",
        calendar: first,
        title:
          "Evento de dia inteiro com um título muito longo que não cabe na coluna",
        day: 4,
      }),
      makeEvent({
        id: "w7",
        calendar: second,
        title: "Fechamento",
        day: 4,
        from: "15:30",
        to: "17:30",
        repeats: true,
      }),
    ],
  }
}

/** A member who may not edit or delete others' events and has nowhere to write. */
function restricted(): ProtoData {
  const team = makeCalendar({
    id: "r1",
    name: "Equipe",
    color: "blue",
    readOnly: true,
  })
  const product = makeCalendar({
    id: "r2",
    name: "Produto",
    color: "teal",
    readOnly: true,
  })
  const clients = makeCalendar({
    id: "r3",
    name: "Clientes",
    color: "amber",
    readOnly: true,
  })
  return {
    canCreate: false,
    calendars: [team, product, clients],
    events: [
      makeEvent({
        id: "r-e1",
        calendar: team,
        title: "Planejamento semanal",
        day: 0,
        from: "10:00",
        to: "11:00",
        links: ["https://meet.google.com/abc-defg-hij"],
        repeats: true,
      }),
      makeEvent({
        id: "r-e2",
        calendar: product,
        title: "Revisão do roadmap",
        day: 1,
        from: "14:00",
        to: "15:30",
        links: ["https://meet.google.com/kqz-mnop-wxy"],
      }),
      makeEvent({
        id: "r-e3",
        calendar: clients,
        title: "Café com Ana",
        day: 2,
        from: "09:00",
        to: "09:30",
      }),
      makeEvent({
        id: "r-e4",
        calendar: team,
        title: "Retiro do time",
        day: 2,
      }),
      makeEvent({
        id: "r-e5",
        calendar: clients,
        title: "Apresentação ao cliente",
        day: 3,
        from: "15:00",
        to: "16:00",
      }),
      makeEvent({
        id: "r-e6",
        calendar: product,
        title: "Retrospectiva",
        day: 4,
        from: "16:00",
        to: "17:00",
        repeats: true,
      }),
    ],
  }
}

export function loadData(set: DataSet): ProtoData {
  if (set === "worst") return worst()
  if (set === "restricted") return restricted()
  return demo()
}
