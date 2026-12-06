import {
  IconArrowRightCircle,
  IconBeach,
  IconCalendar,
  IconCalendarEvent,
  IconCalendarMonth,
  IconCalendarPlus,
  IconCalendarWeek,
  IconColorSwatch,
  IconDevices,
  IconDoorExit,
  IconFileExport,
  IconFingerprint,
  IconHistory,
  IconKey,
  IconLayoutSidebar,
  IconLogout,
  IconMail,
  IconMailForward,
  IconPalette,
  IconPlus,
  IconSettings,
  IconShield,
  IconShieldPlus,
  IconSwitchHorizontal,
  IconTrash,
  IconUser,
  IconUserCircle,
  IconUserPlus,
  IconUserX,
  IconUsers,
  type Icon,
} from "@tabler/icons-react"

import type { Role } from "./data"
import { fold } from "./engine"

/** The command model shared by the three variants. Prototype only. */

export type CommandGroup = "create" | "calendar" | "app" | "settings" | "sensitive"
export type PageId = "theme" | "space"

export type Command = {
  id: string
  label: string
  /** Synonyms, folded at load: "criar" finds "Novo evento". */
  keywords: string[]
  icon: Icon
  group: CommandGroup
  /** "run": does something. "navigate": opens a screen. "page": drills into a sub-list. */
  kind: "run" | "navigate" | "page"
  page?: PageId
  shortcut?: string
  /** Settings breadcrumb, e.g. "Configurações › Espaço". */
  path?: string
  /** Only navigates to the section; the destructive step happens there. */
  sensitive?: boolean
  /** Hidden for the "member" role. */
  gated?: boolean
}

type Def = Omit<Command, "keywords"> & { keywords?: string[] }

const SPACE = "Configurações › Espaço"
const ACCOUNT = "Configurações › Conta"

const DEFS: Def[] = [
  // Criar
  {
    id: "new-event",
    label: "Novo evento",
    keywords: ["criar", "agendar", "reunião", "compromisso", "marcar", "adicionar evento"],
    icon: IconCalendarPlus,
    group: "create",
    kind: "run",
    shortcut: "N",
  },
  {
    id: "new-calendar",
    label: "Novo calendário",
    keywords: ["criar", "adicionar", "agenda"],
    icon: IconPlus,
    group: "create",
    kind: "run",
  },
  {
    id: "invite",
    label: "Convidar membro",
    keywords: ["convite", "adicionar pessoa", "pessoa", "equipe", "e-mail"],
    icon: IconUserPlus,
    group: "create",
    kind: "run",
    gated: true,
  },
  {
    id: "new-role",
    label: "Novo cargo",
    keywords: ["criar", "permissões", "função", "papel"],
    icon: IconShieldPlus,
    group: "create",
    kind: "run",
    gated: true,
  },
  {
    id: "new-space",
    label: "Criar espaço",
    keywords: ["novo espaço", "organização", "equipe", "workspace"],
    icon: IconPlus,
    group: "create",
    kind: "run",
  },
  {
    id: "add-passkey",
    label: "Adicionar passkey",
    keywords: ["chave de acesso", "biometria", "segurança", "entrar sem senha"],
    icon: IconFingerprint,
    group: "create",
    kind: "run",
  },
  // Calendário
  {
    id: "today",
    label: "Ir para hoje",
    keywords: ["hoje", "agora", "data atual"],
    icon: IconCalendarEvent,
    group: "calendar",
    kind: "run",
    shortcut: "T",
  },
  {
    id: "view-day",
    label: "Visão Dia",
    keywords: ["dia", "um dia", "visualização", "modo"],
    icon: IconCalendar,
    group: "calendar",
    kind: "run",
    shortcut: "D",
  },
  {
    id: "view-week",
    label: "Visão Semana",
    keywords: ["semana", "semanal", "visualização", "modo"],
    icon: IconCalendarWeek,
    group: "calendar",
    kind: "run",
    shortcut: "S",
  },
  {
    id: "view-month",
    label: "Visão Mês",
    keywords: ["mês", "mensal", "visualização", "modo"],
    icon: IconCalendarMonth,
    group: "calendar",
    kind: "run",
    shortcut: "M",
  },
  {
    id: "export",
    label: "Exportar agenda",
    keywords: ["pdf", "excel", "word", "imprimir", "baixar", "download"],
    icon: IconFileExport,
    group: "calendar",
    kind: "run",
    shortcut: "E",
  },
  {
    id: "sidebar",
    label: "Mostrar/ocultar barra lateral",
    keywords: ["menu", "painel", "esconder", "recolher", "calendários"],
    icon: IconLayoutSidebar,
    group: "calendar",
    kind: "run",
    shortcut: "⌘B",
  },
  // App
  {
    id: "theme",
    label: "Mudar tema…",
    keywords: ["claro", "escuro", "sistema", "aparência", "dark", "light", "modo escuro"],
    icon: IconPalette,
    group: "app",
    kind: "page",
    page: "theme",
  },
  {
    id: "switch-space",
    label: "Trocar de espaço…",
    keywords: ["alternar", "mudar de espaço", "organização", "equipe", "workspace"],
    icon: IconSwitchHorizontal,
    group: "app",
    kind: "page",
    page: "space",
  },
  // Configurações › Espaço
  {
    id: "s-general",
    label: "Geral",
    keywords: ["nome do espaço", "logo", "ajustes"],
    icon: IconSettings,
    group: "settings",
    kind: "navigate",
    path: SPACE,
  },
  {
    id: "s-vivid",
    label: "Cores vivas",
    keywords: ["aparência", "cores", "paleta", "vivid"],
    icon: IconColorSwatch,
    group: "settings",
    kind: "navigate",
    path: SPACE,
    gated: true,
  },
  {
    id: "s-holidays",
    label: "Feriados",
    keywords: ["calendário de feriados", "brasil", "datas"],
    icon: IconBeach,
    group: "settings",
    kind: "navigate",
    path: SPACE,
    gated: true,
  },
  {
    id: "s-members",
    label: "Membros",
    keywords: ["pessoas", "equipe", "usuários"],
    icon: IconUsers,
    group: "settings",
    kind: "navigate",
    path: SPACE,
  },
  {
    id: "s-pending",
    label: "Convites pendentes",
    keywords: ["convidados", "aguardando", "reenviar"],
    icon: IconMailForward,
    group: "settings",
    kind: "navigate",
    path: SPACE,
    gated: true,
  },
  {
    id: "s-roles",
    label: "Cargos",
    keywords: ["permissões", "funções", "papéis", "acesso"],
    icon: IconShield,
    group: "settings",
    kind: "navigate",
    path: SPACE,
    gated: true,
  },
  {
    id: "s-audit",
    label: "Auditoria",
    keywords: ["registro", "log", "histórico", "atividade"],
    icon: IconHistory,
    group: "settings",
    kind: "navigate",
    path: SPACE,
    gated: true,
  },
  // Configurações › Conta
  {
    id: "s-account",
    label: "Conta",
    keywords: ["e-mail", "minha conta", "dados"],
    icon: IconUserCircle,
    group: "settings",
    kind: "navigate",
    path: ACCOUNT,
  },
  {
    id: "s-profile",
    label: "Perfil",
    keywords: ["nome", "foto", "avatar"],
    icon: IconUser,
    group: "settings",
    kind: "navigate",
    path: ACCOUNT,
  },
  {
    id: "s-password",
    label: "Senha",
    keywords: ["trocar senha", "alterar senha", "segurança"],
    icon: IconKey,
    group: "settings",
    kind: "navigate",
    path: ACCOUNT,
  },
  {
    id: "s-passkeys",
    label: "Passkeys",
    keywords: ["chaves de acesso", "biometria", "segurança"],
    icon: IconFingerprint,
    group: "settings",
    kind: "navigate",
    path: ACCOUNT,
  },
  {
    id: "s-sessions",
    label: "Sessões",
    keywords: ["dispositivos", "aparelhos", "logins", "segurança"],
    icon: IconDevices,
    group: "settings",
    kind: "navigate",
    path: ACCOUNT,
  },
  {
    id: "s-invites",
    label: "Convites",
    keywords: ["recebidos", "espaços", "aceitar"],
    icon: IconMail,
    group: "settings",
    kind: "navigate",
    path: ACCOUNT,
  },
  // Sensíveis: só levam à seção; o passo destrutivo acontece lá.
  {
    id: "x-transfer",
    label: "Transferir propriedade…",
    keywords: ["dono", "proprietário", "passar espaço"],
    icon: IconArrowRightCircle,
    group: "sensitive",
    kind: "navigate",
    path: SPACE,
    sensitive: true,
    gated: true,
  },
  {
    id: "x-leave-space",
    label: "Sair do espaço…",
    keywords: ["deixar espaço", "abandonar"],
    icon: IconDoorExit,
    group: "sensitive",
    kind: "navigate",
    path: SPACE,
    sensitive: true,
  },
  {
    id: "x-delete-space",
    label: "Excluir espaço…",
    keywords: ["apagar espaço", "remover espaço", "deletar"],
    icon: IconTrash,
    group: "sensitive",
    kind: "navigate",
    path: SPACE,
    sensitive: true,
    gated: true,
  },
  {
    id: "x-delete-account",
    label: "Excluir conta…",
    keywords: ["apagar conta", "remover conta", "deletar"],
    icon: IconUserX,
    group: "sensitive",
    kind: "navigate",
    path: ACCOUNT,
    sensitive: true,
  },
  {
    id: "x-sign-out",
    label: "Sair da conta…",
    keywords: ["logout", "sair", "desconectar", "encerrar sessão"],
    icon: IconLogout,
    group: "sensitive",
    kind: "navigate",
    path: ACCOUNT,
    sensitive: true,
  },
]

export const COMMANDS: Command[] = DEFS.map((d) => ({ ...d, keywords: d.keywords ?? [] }))

/** Folded keyword lists, so the search does not fold on every keystroke. */
const folded = new Map(
  COMMANDS.map((c) => [
    c.id,
    {
      label: fold(c.label),
      keys: [...c.keywords, ...(c.path ? c.path.split(" › ") : [])].map(fold),
    },
  ])
)
export const foldedCommand = (c: Command) => folded.get(c.id)!

export function allowed(command: Command, role: Role) {
  return !(command.gated && role === "member")
}

const SUGGESTION_IDS = ["new-event", "today", "invite", "s-general", "export"]

/** Exactly four, from a short candidate list so a hidden one is replaced. */
export function suggestions(role: Role) {
  return SUGGESTION_IDS.map((id) => COMMANDS.find((c) => c.id === id)!)
    .filter((c) => allowed(c, role))
    .slice(0, 4)
}

/** "Configurações › Espaço" → "Espaço"; when that repeats the label ("Conta"), the first part. */
export function crumb(command: Command) {
  if (!command.path) return undefined
  const parts = command.path.split(" › ")
  const last = parts.at(-1)!
  return fold(last) === fold(command.label.replace(/…$/, "")) ? parts[0] : last
}

export const THEME_OPTIONS = [
  { id: "light", label: "Claro" },
  { id: "dark", label: "Escuro" },
  { id: "system", label: "Sistema" },
] as const
export type ThemeChoice = (typeof THEME_OPTIONS)[number]["id"]
