import type { CalendarColor } from "api/calendar-shared"

/** Prototype data. Never imported by production code. */

export type ProtoCalendar = {
  id: string
  name: string
  color: CalendarColor
  /** "space": everyone in the space sees it; "private": "Só eu". */
  visibility: "space" | "private"
}

export type ProtoEvent = {
  id: string
  calendarId: string
  title: string
  description?: string
  links: string[]
  start: Date
  end: Date
  allDay?: boolean
  /** Human repeat label when the event is one occurrence of a series. */
  repeats?: string
}

export type ProtoSpace = { id: string; name: string; current?: boolean }

export type ProtoData = {
  calendars: ProtoCalendar[]
  events: ProtoEvent[]
  spaces: ProtoSpace[]
  today: Date
}

export type Role = "owner" | "member"

export type DataSet = "demo" | "worst" | "empty"

/** The prototype's "now": Saturday, 5 Dec 2026, 10:20. */
export const TODAY = new Date(2026, 11, 5, 10, 20)

function at(dayOffset: number, hour: number, minute = 0) {
  const d = new Date(TODAY)
  d.setDate(d.getDate() + dayOffset)
  d.setHours(hour, minute, 0, 0)
  return d
}

function plus(date: Date, minutes: number) {
  return new Date(date.getTime() + minutes * 60_000)
}

const CALENDARS: ProtoCalendar[] = [
  { id: "cal-equipe", name: "Equipe", color: "blue", visibility: "space" },
  { id: "cal-clientes", name: "Clientes", color: "teal", visibility: "space" },
  { id: "cal-produto", name: "Produto", color: "lilac", visibility: "space" },
  { id: "cal-financeiro", name: "Financeiro", color: "amber", visibility: "space" },
  { id: "cal-pessoal", name: "Pessoal", color: "rose", visibility: "private" },
  { id: "cal-feriados", name: "Feriados", color: "stone", visibility: "space" },
]

type Seed = {
  cal: string
  title: string
  day: number
  hour: number
  minute?: number
  minutes?: number
  description?: string
  links?: string[]
  allDay?: boolean
  repeats?: string
}

const SEEDS: Seed[] = [
  // This week (Mon 30 Nov .. Sun 6 Dec)
  {
    cal: "cal-equipe",
    title: "Daily da equipe",
    day: -5,
    hour: 9,
    minutes: 15,
    description: "Bloqueios, prioridades do dia e quem precisa de ajuda.",
    links: ["https://meet.google.com/kfa-vqzt-pxe"],
    repeats: "Todo dia útil",
  },
  {
    cal: "cal-produto",
    title: "Revisão do onboarding",
    day: -5,
    hour: 14,
    minutes: 60,
    description:
      "Passar pelo fluxo novo de convite por e-mail com a Marina e decidir o texto da etapa Calendário.",
    links: [
      "https://www.figma.com/design/Q8mX2/Onboarding-v3",
      "https://meet.google.com/rty-ombp-zka",
    ],
  },
  {
    cal: "cal-clientes",
    title: "Kickoff Padaria Bom Grão",
    day: -4,
    hour: 10,
    minutes: 90,
    description:
      "Primeira conversa com a Luana e o Seu Antônio. Levar proposta impressa e o cronograma de implantação.",
    links: ["https://zoom.us/j/84213377120"],
  },
  {
    cal: "cal-financeiro",
    title: "Fechamento do mês",
    day: -4,
    hour: 16,
    minutes: 60,
    description: "Conciliação do Itaú e do Nubank PJ, notas emitidas e pendências com a contabilidade.",
    links: ["https://docs.google.com/spreadsheets/d/1fXc9/fechamento-novembro"],
  },
  {
    cal: "cal-equipe",
    title: "1:1 com Ana Ribeiro",
    day: -3,
    hour: 11,
    minutes: 30,
    description: "Plano de carreira, feedback do último ciclo e férias de janeiro.",
    repeats: "A cada 2 semanas",
  },
  {
    cal: "cal-pessoal",
    title: "Consulta Dra. Helena",
    day: -3,
    hour: 17,
    minutes: 45,
    description: "Clínica Moinhos, sala 304. Levar os exames de sangue.",
  },
  {
    cal: "cal-produto",
    title: "Planejamento do trimestre",
    day: -2,
    hour: 9,
    minute: 30,
    minutes: 120,
    description:
      "Metas do Q1 2027: busca global, app para celular e relatórios. Cada área traz três apostas.",
    links: [
      "https://www.notion.so/muller/Q1-2027-planejamento-8a1f",
      "https://meet.google.com/pxa-hhwe-rmc",
    ],
  },
  {
    cal: "cal-clientes",
    title: "Apresentação para a Clínica Viver Bem",
    day: -2,
    hour: 15,
    minutes: 60,
    description: "Demo do calendário compartilhado para a recepção e os seis médicos.",
    links: ["https://teams.microsoft.com/l/meetup-join/19%3ameeting_viverbem"],
  },
  {
    cal: "cal-equipe",
    title: "Almoço de fim de ano",
    day: -1,
    hour: 12,
    minute: 30,
    minutes: 120,
    description: "Restaurante Tuyuyú. Reserva no nome do Guilherme para 14 pessoas.",
  },
  {
    cal: "cal-pessoal",
    title: "Corrida no Parcão",
    day: 0,
    hour: 7,
    minutes: 60,
    repeats: "Todo sábado",
  },
  {
    cal: "cal-pessoal",
    title: "Aniversário da Júlia",
    day: 1,
    hour: 0,
    allDay: true,
    description: "Comprar o presente na Livraria Baleia até sexta.",
  },
  // Next weeks
  {
    cal: "cal-clientes",
    title: "Retorno Padaria Bom Grão",
    day: 3,
    hour: 10,
    minutes: 45,
    description: "Ajustes na proposta: duas unidades, depois a terceira em março.",
    links: ["https://zoom.us/j/84213377120"],
  },
  {
    cal: "cal-financeiro",
    title: "Vencimento DAS",
    day: 15,
    hour: 0,
    allDay: true,
    description: "Simples Nacional, competência novembro. Boleto no portal do e-CAC.",
    links: ["https://www8.receita.fazenda.gov.br/SimplesNacional/"],
    repeats: "Todo mês",
  },
  {
    cal: "cal-produto",
    title: "Revisão de design: busca global",
    day: 4,
    hour: 14,
    minutes: 60,
    description:
      "Comparar os três protótipos da pesquisa: paleta, filtro na grade e painel lateral.",
    links: [
      "https://www.figma.com/design/Zk2pL/Busca-global",
      "https://meet.google.com/qwe-rtyu-iop",
    ],
  },
  {
    cal: "cal-equipe",
    title: "Retrospectiva do ano",
    day: 12,
    hour: 16,
    minutes: 90,
    description: "O que funcionou em 2026, o que paramos de fazer e um brinde no final.",
    links: ["https://miro.com/app/board/uXjVN-retro-2026"],
  },
  {
    cal: "cal-feriados",
    title: "Natal",
    day: 20,
    hour: 0,
    allDay: true,
  },
  {
    cal: "cal-feriados",
    title: "Confraternização Universal",
    day: 27,
    hour: 0,
    allDay: true,
  },
  {
    cal: "cal-pessoal",
    title: "Voo para Florianópolis",
    day: 22,
    hour: 8,
    minute: 40,
    minutes: 75,
    description: "GOL G3 1146, POA → FLN. Localizador KX7Q2M. Bagagem de mão só.",
  },
  {
    cal: "cal-clientes",
    title: "Treinamento da recepção — Clínica Viver Bem",
    day: 38,
    hour: 9,
    minutes: 180,
    description: "Presencial na Rua Padre Chagas, 185. Levar o notebook reserva.",
  },
  {
    cal: "cal-financeiro",
    title: "Reunião com a contabilidade",
    day: 40,
    hour: 11,
    minutes: 60,
    description: "Pró-labore 2027, distribuição de lucros e o novo regime.",
    links: ["https://meet.google.com/cnt-abil-dade"],
  },
  // Past
  {
    cal: "cal-clientes",
    title: "Proposta enviada — Padaria Bom Grão",
    day: -12,
    hour: 15,
    minutes: 30,
    description: "Versão 2 da proposta com o desconto de implantação.",
    links: ["https://drive.google.com/file/d/1Bv7/proposta-bom-grao-v2.pdf"],
  },
  {
    cal: "cal-produto",
    title: "Revisão do onboarding (rascunho)",
    day: -19,
    hour: 14,
    minutes: 60,
    description: "Primeira passada nos textos com a Marina.",
    links: ["https://www.figma.com/design/Q8mX2/Onboarding-v3"],
  },
  {
    cal: "cal-equipe",
    title: "1:1 com Ana Ribeiro",
    day: -17,
    hour: 11,
    minutes: 30,
    description: "Feedback do ciclo e metas de dezembro.",
    repeats: "A cada 2 semanas",
  },
  {
    cal: "cal-feriados",
    title: "Proclamação da República",
    day: -20,
    hour: 0,
    allDay: true,
  },
  {
    cal: "cal-financeiro",
    title: "Fechamento do mês",
    day: -35,
    hour: 16,
    minutes: 60,
    description: "Conciliação de outubro.",
    links: ["https://docs.google.com/spreadsheets/d/1fXc9/fechamento-outubro"],
  },
  {
    cal: "cal-pessoal",
    title: "Dentista — Dr. Paulo",
    day: -41,
    hour: 18,
    minutes: 40,
    description: "Limpeza. Consultório na Av. Independência, 1211.",
  },
]

function fromSeeds(seeds: Seed[]): ProtoEvent[] {
  return seeds.map((seed, index) => {
    const start = at(seed.day, seed.hour, seed.minute ?? 0)
    const end = seed.allDay ? at(seed.day + 1, 0) : plus(start, seed.minutes ?? 60)
    return {
      id: `evt-${index}`,
      calendarId: seed.cal,
      title: seed.title,
      ...(seed.description ? { description: seed.description } : {}),
      links: seed.links ?? [],
      start,
      end,
      ...(seed.allDay ? { allDay: true } : {}),
      ...(seed.repeats ? { repeats: seed.repeats } : {}),
    }
  })
}

const WORST_CALENDARS: ProtoCalendar[] = [
  ...CALENDARS,
  {
    id: "cal-longo",
    name: "Comitê de Governança, Riscos e Conformidade Regulatória do Grupo",
    color: "green",
    visibility: "space",
  },
  { id: "cal-x", name: "X", color: "orange", visibility: "private" },
]

const WORST_EXTRA: Seed[] = [
  {
    cal: "cal-longo",
    title:
      "Reunião extraordinária do Comitê de Governança para revisar a política de retenção de documentos fiscais e trabalhistas de todas as unidades",
    day: -5,
    hour: 9,
    minutes: 30,
    description:
      "Pauta: 1) leitura da ata anterior; 2) prazos legais por tipo de documento; 3) proposta de digitalização; 4) responsáveis por unidade; 5) assuntos gerais. ".repeat(4),
    links: [
      "https://teams.microsoft.com/l/meetup-join/19%3ameeting_ZmYzNDk0YjAtYzQ1Zi00ZDQ5LWE3YjItOWQ2MWE0NjU5ZTNh%40thread.v2/0?context=%7b%22Tid%22%3a%22a1b2c3%22%7d",
      "https://sharepoint.example.com/sites/governanca/Shared%20Documents/Pol%C3%ADtica%20de%20reten%C3%A7%C3%A3o%20v12%20FINAL%20(2).docx",
      "https://meet.google.com/aaa-bbbb-ccc",
      "https://zoom.us/j/1234567890?pwd=QWERTYUIOPASDFGHJKL",
      "https://www.notion.so/muller/very-long-page-name-that-keeps-going-and-going-0123456789abcdef",
    ],
  },
  { cal: "cal-x", title: "x", day: -4, hour: 13, minutes: 15 },
  {
    cal: "cal-equipe",
    title: "🎉🎂🥳 Festa surpresa 🎈🎁",
    day: -3,
    hour: 18,
    minutes: 120,
    description: "Não contar para ninguém 🤫",
  },
  {
    cal: "cal-clientes",
    title: "会議：東京オフィスとの定例 / Тестовая встреча / اجتماع",
    day: -2,
    hour: 7,
    minutes: 60,
    description: "多言語のテスト。Проверка кириллицы. اختبار النص العربي.",
  },
  {
    cal: "cal-produto",
    title: "Sem descrição nem link",
    day: -1,
    hour: 10,
    minutes: 30,
  },
  {
    cal: "cal-equipe",
    title: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
    day: 2,
    hour: 9,
    minutes: 60,
  },
]

/** Many "Reunião" events across two years, so a common word returns hundreds. */
function bulk(): Seed[] {
  const titles = [
    "Reunião semanal de vendas",
    "Reunião com fornecedor",
    "Reunião de pauta",
    "Revisão de contrato",
    "Call com cliente",
    "Reunião de alinhamento",
  ]
  const cals = ["cal-equipe", "cal-clientes", "cal-produto", "cal-financeiro"]
  const seeds: Seed[] = []
  for (let i = 0; i < 320; i++) {
    const day = -360 + i * 2 + (i % 3)
    seeds.push({
      cal: cals[i % cals.length]!,
      title: `${titles[i % titles.length]} #${i + 1}`,
      day,
      hour: 8 + (i % 10),
      minute: i % 2 ? 30 : 0,
      minutes: 30 + (i % 4) * 15,
      ...(i % 5 === 0
        ? { description: "Ata no drive compartilhado. Reunião recorrente da área." }
        : {}),
      ...(i % 7 === 0 ? { links: [`https://meet.google.com/reu-${i}-nia`] } : {}),
    })
  }
  return seeds
}

const SPACES: ProtoSpace[] = [
  { id: "sp-1", name: "Müller Studio", current: true },
  { id: "sp-2", name: "Família" },
  { id: "sp-3", name: "Clínica Viver Bem" },
]

const WORST_SPACES: ProtoSpace[] = [
  { id: "sp-1", name: "Müller Studio", current: true },
  { id: "sp-2", name: "Associação dos Moradores e Amigos do Bairro Menino Deus e Adjacências" },
  { id: "sp-3", name: "X" },
  { id: "sp-4", name: "Clínica Viver Bem — Unidade Moinhos de Vento" },
  { id: "sp-5", name: "Família" },
  { id: "sp-6", name: "東京オフィス" },
  { id: "sp-7", name: "Grupo de Corrida do Parcão" },
  { id: "sp-8", name: "Comitê de Governança, Riscos e Conformidade Regulatória do Grupo" },
  { id: "sp-9", name: "Padaria Bom Grão" },
  { id: "sp-10", name: "🎉 Festas e Eventos" },
  { id: "sp-11", name: "Escola de Música Villa-Lobos (Turmas da Manhã, Tarde e Noite)" },
  { id: "sp-12", name: "Projeto Pessoal" },
]

export function loadData(set: DataSet): ProtoData {
  if (set === "empty") return { calendars: CALENDARS, events: [], spaces: SPACES, today: TODAY }
  if (set === "worst") {
    return {
      calendars: WORST_CALENDARS,
      events: fromSeeds([...SEEDS, ...WORST_EXTRA, ...bulk()]),
      spaces: WORST_SPACES,
      today: TODAY,
    }
  }
  return { calendars: CALENDARS, events: fromSeeds(SEEDS), spaces: SPACES, today: TODAY }
}
