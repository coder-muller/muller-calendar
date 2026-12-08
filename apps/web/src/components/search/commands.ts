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
  IconFingerprint,
  IconHistory,
  IconKey,
  IconLayoutSidebar,
  IconLogout,
  IconMail,
  IconMailForward,
  IconPalette,
  IconPlus,
  IconPrinter,
  IconSettings,
  IconSwitchHorizontal,
  IconTemplate,
  IconTrash,
  IconUser,
  IconUserCircle,
  IconUserPlus,
  IconUserX,
  IconUsers,
  type Icon,
} from "@tabler/icons-react"
import { useMemo } from "react"

import { useCanCreateEvent } from "@/components/calendar/event-sheet/use-can-create-event"
import type { CommandAction } from "@/components/search/command-types"
import { IS_MAC, MOD } from "@/components/search/modifier"
import { can, useCurrentSpace, useMySpaces } from "@/lib/spaces/queries"
import { useTemplates } from "@/lib/templates/queries"
import type { CurrentSpace } from "@/lib/spaces/types"

export type PaletteCommand = {
  id: string
  label: string
  /** Synonyms: "criar" finds "Novo evento". */
  keywords: readonly string[]
  icon: Icon
  /** "actions" does something; "settings" opens a settings page or section. */
  group: "actions" | "settings"
  action: CommandAction
  /** Keyboard shortcut shown at the right (actions). */
  shortcut?: string
  /** Where a setting lives, shown at the right ("Espaço", "Conta"). */
  scope?: string
}

type Gate = {
  me: CurrentSpace["me"] | undefined
  canCreateEvent: boolean
  manySpaces: boolean
  hasTemplates: boolean
}

type Def = Omit<PaletteCommand, "keywords"> & {
  keywords?: readonly string[]
  /** Hidden when it says no; hidden while `me` loads for any `needsMe` gate. */
  gate?: (gate: Gate) => boolean
}

const SPACE = "Espaço"
const ACCOUNT = "Conta"

const nav = (
  to: Extract<CommandAction, { type: "navigate" }>["to"],
  hash?: string
): CommandAction =>
  hash ? { type: "navigate", to, hash } : { type: "navigate", to }

const intent = (
  value: Extract<CommandAction, { type: "intent" }>["intent"]
): CommandAction => ({ type: "intent", intent: value })

const DEFS: readonly Def[] = [
  // Ações
  {
    id: "new-event",
    label: "Novo evento",
    keywords: ["criar", "agendar", "reunião", "compromisso", "marcar"],
    icon: IconCalendarPlus,
    group: "actions",
    action: intent("new-event"),
    shortcut: "N",
    gate: ({ canCreateEvent }) => canCreateEvent,
  },
  {
    id: "new-event-from-template",
    label: "Novo evento de modelo…",
    keywords: ["modelo", "template", "criar", "agendar", "padrão"],
    icon: IconTemplate,
    group: "actions",
    action: { type: "page", page: "template" },
    gate: ({ canCreateEvent, hasTemplates }) => canCreateEvent && hasTemplates,
  },
  {
    id: "new-calendar",
    label: "Novo calendário",
    keywords: ["criar", "adicionar", "agenda"],
    icon: IconPlus,
    group: "actions",
    // Anyone may create a personal ("Só eu") calendar, as in the sidebar.
    action: intent("new-calendar"),
  },
  {
    id: "invite-member",
    label: "Convidar membro",
    keywords: ["convite", "adicionar pessoa", "pessoa", "chamar", "equipe"],
    icon: IconUserPlus,
    group: "actions",
    action: intent("invite-member"),
    gate: ({ me }) => can(me, "invitation", "create"),
  },
  {
    id: "create-space",
    label: "Criar espaço",
    keywords: ["novo espaço", "organização", "equipe", "workspace"],
    icon: IconPlus,
    group: "actions",
    action: intent("create-space"),
  },
  {
    id: "add-passkey",
    label: "Adicionar passkey",
    keywords: ["chave de acesso", "biometria", "segurança", "entrar sem senha"],
    icon: IconFingerprint,
    group: "actions",
    action: intent("add-passkey"),
  },
  {
    id: "today",
    label: "Ir para hoje",
    keywords: ["hoje", "agora", "data atual"],
    icon: IconCalendarEvent,
    group: "actions",
    action: { type: "today" },
    shortcut: "T",
  },
  {
    id: "view-day",
    label: "Visão Dia",
    keywords: ["dia", "um dia", "visualização", "modo"],
    icon: IconCalendar,
    group: "actions",
    action: { type: "view", view: "day" },
    shortcut: "D",
  },
  {
    id: "view-week",
    label: "Visão Semana",
    keywords: ["semana", "semanal", "visualização", "modo"],
    icon: IconCalendarWeek,
    group: "actions",
    action: { type: "view", view: "week" },
    shortcut: "S",
  },
  {
    id: "view-month",
    label: "Visão Mês",
    keywords: ["mês", "mensal", "visualização", "modo"],
    icon: IconCalendarMonth,
    group: "actions",
    action: { type: "view", view: "month" },
    shortcut: "M",
  },
  {
    id: "export",
    label: "Exportar agenda",
    keywords: ["pdf", "excel", "word", "imprimir", "baixar", "download"],
    icon: IconPrinter,
    group: "actions",
    action: intent("export"),
    shortcut: "E",
  },
  {
    id: "toggle-sidebar",
    label: "Mostrar/ocultar barra lateral",
    keywords: ["menu", "painel", "esconder", "recolher", "calendários"],
    icon: IconLayoutSidebar,
    group: "actions",
    action: intent("toggle-sidebar"),
    shortcut: `${MOD}B`,
  },
  {
    id: "theme",
    label: "Mudar tema…",
    keywords: [
      "modo escuro",
      "claro",
      "escuro",
      "sistema",
      "aparência",
      "dark",
    ],
    icon: IconPalette,
    group: "actions",
    action: { type: "page", page: "theme" },
    shortcut: IS_MAC ? "⌥D" : "Alt+D",
  },
  {
    id: "switch-space",
    label: "Trocar de espaço…",
    keywords: [
      "alternar",
      "mudar de espaço",
      "organização",
      "equipe",
      "workspace",
    ],
    icon: IconSwitchHorizontal,
    group: "actions",
    action: { type: "page", page: "space" },
    gate: ({ manySpaces }) => manySpaces,
  },
  {
    id: "sign-out",
    label: "Sair da conta…",
    keywords: ["logout", "sair", "desconectar", "encerrar sessão"],
    icon: IconLogout,
    group: "actions",
    action: { type: "page", page: "sign-out" },
  },
  // Configurações › Espaço
  {
    id: "s-general",
    label: "Geral",
    keywords: ["nome do espaço", "logo", "ajustes"],
    icon: IconSettings,
    group: "settings",
    action: nav("/settings/space"),
    shortcut: IS_MAC ? "⌘⇧," : "Ctrl+Shift+,",
    scope: SPACE,
  },
  {
    id: "s-appearance",
    label: "Aparência",
    keywords: ["cores vivas", "cores", "paleta", "vivid"],
    icon: IconColorSwatch,
    group: "settings",
    action: nav("/settings/space", "aparencia"),
    scope: SPACE,
  },
  {
    id: "s-holidays",
    label: "Feriados",
    keywords: ["calendário de feriados", "brasil", "datas"],
    icon: IconBeach,
    group: "settings",
    action: nav("/settings/space", "feriados"),
    scope: SPACE,
  },
  {
    id: "s-members",
    label: "Membros",
    keywords: ["pessoas", "equipe", "usuários", "permissões", "acesso"],
    icon: IconUsers,
    group: "settings",
    action: nav("/settings/members"),
    scope: SPACE,
  },
  {
    id: "s-templates",
    label: "Modelos",
    keywords: ["templates", "modelos de evento", "padrão", "campos"],
    icon: IconTemplate,
    group: "settings",
    action: nav("/settings/templates"),
    scope: SPACE,
  },
  {
    id: "s-pending",
    label: "Convites pendentes",
    keywords: ["convidados", "aguardando", "reenviar"],
    icon: IconMailForward,
    group: "settings",
    action: nav("/settings/members", "convites-pendentes"),
    scope: SPACE,
    gate: ({ me }) => can(me, "invitation", "create"),
  },
  {
    id: "s-audit",
    label: "Auditoria",
    keywords: ["registro", "log", "histórico", "atividade"],
    icon: IconHistory,
    group: "settings",
    action: nav("/settings/audit"),
    scope: SPACE,
    gate: ({ me }) => can(me, "audit", "read"),
  },
  // Configurações › Conta
  {
    id: "s-account",
    label: "Conta",
    keywords: ["e-mail", "minha conta", "dados"],
    icon: IconUserCircle,
    group: "settings",
    action: nav("/settings/account"),
    scope: "Conta",
  },
  {
    id: "s-profile",
    label: "Perfil",
    keywords: ["nome", "foto", "avatar"],
    icon: IconUser,
    group: "settings",
    action: nav("/settings/account", "perfil"),
    scope: ACCOUNT,
  },
  {
    id: "s-password",
    label: "Senha",
    keywords: ["trocar senha", "alterar senha", "segurança"],
    icon: IconKey,
    group: "settings",
    action: nav("/settings/account", "senha"),
    scope: ACCOUNT,
  },
  {
    id: "s-passkeys",
    label: "Passkeys",
    keywords: ["chaves de acesso", "biometria", "segurança"],
    icon: IconFingerprint,
    group: "settings",
    action: nav("/settings/account", "passkeys"),
    scope: ACCOUNT,
  },
  {
    id: "s-sessions",
    label: "Sessões",
    keywords: ["dispositivos", "aparelhos", "logins", "segurança"],
    icon: IconDevices,
    group: "settings",
    action: nav("/settings/account", "sessoes"),
    scope: ACCOUNT,
  },
  {
    id: "s-invitations",
    label: "Convites",
    keywords: ["recebidos", "espaços", "aceitar"],
    icon: IconMail,
    group: "settings",
    action: nav("/settings/invitations"),
    scope: ACCOUNT,
  },
  // Sensíveis: só levam à seção; o passo destrutivo acontece lá.
  {
    id: "x-transfer",
    label: "Transferir propriedade…",
    keywords: ["dono", "proprietário", "passar espaço"],
    icon: IconArrowRightCircle,
    group: "settings",
    action: nav("/settings/space", "transfer"),
    scope: SPACE,
    gate: ({ me }) => me?.isOwner === true,
  },
  {
    id: "x-leave-space",
    label: "Sair do espaço…",
    keywords: ["deixar espaço", "abandonar"],
    icon: IconDoorExit,
    group: "settings",
    action: nav("/settings/space", "sair-do-espaco"),
    scope: SPACE,
    gate: ({ me }) => me !== undefined && !me.isOwner,
  },
  {
    id: "x-delete-space",
    label: "Excluir espaço…",
    keywords: ["apagar", "deletar", "remover", "apagar espaço"],
    icon: IconTrash,
    group: "settings",
    action: nav("/settings/space", "excluir-espaco"),
    scope: SPACE,
    gate: ({ me }) => me?.isOwner === true,
  },
  {
    id: "x-delete-account",
    label: "Excluir conta…",
    keywords: ["apagar", "deletar", "remover", "apagar conta"],
    icon: IconUserX,
    group: "settings",
    action: nav("/settings/account", "excluir-conta"),
    scope: ACCOUNT,
  },
]

/** The commands this person may run, in catalogue order. */
export function useCommands(): PaletteCommand[] {
  const current = useCurrentSpace()
  const spaces = useMySpaces()
  const canCreateEvent = useCanCreateEvent()
  const me = current.data?.me
  const manySpaces = (spaces.data?.length ?? 0) > 1
  const hasTemplates = (useTemplates().data?.length ?? 0) > 0

  return useMemo(() => {
    const gate: Gate = { me, canCreateEvent, manySpaces, hasTemplates }
    return DEFS.flatMap((def): PaletteCommand[] => {
      if (def.gate && !def.gate(gate)) return []
      return [
        {
          id: def.id,
          label: def.label,
          keywords: def.keywords ?? [],
          icon: def.icon,
          group: def.group,
          action: def.action,
          ...(def.shortcut ? { shortcut: def.shortcut } : {}),
          ...(def.scope ? { scope: def.scope } : {}),
        },
      ]
    })
  }, [me, canCreateEvent, manySpaces, hasTemplates])
}

const SUGGESTION_IDS = [
  "new-event",
  "today",
  "invite-member",
  "s-general",
  "export",
]

/** Four to show before anything is typed; a hidden one is replaced by the next. */
export function suggestedCommands(
  commands: readonly PaletteCommand[]
): PaletteCommand[] {
  return SUGGESTION_IDS.flatMap((id) => {
    const command = commands.find((candidate) => candidate.id === id)
    return command ? [command] : []
  }).slice(0, 4)
}
