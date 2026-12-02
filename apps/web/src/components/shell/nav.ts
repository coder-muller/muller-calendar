import type { ComponentType } from "react"
import {
  IconHome,
  IconSettings,
  IconShieldCheck,
  IconUsers,
} from "@tabler/icons-react"

import { can } from "@/lib/spaces/queries"
import type { CurrentSpace } from "@/lib/spaces/types"

export type NavItem = {
  to: "/app" | "/settings/members" | "/settings/roles" | "/settings/space"
  label: string
  icon: ComponentType<{ className?: string }>
  /**
   * Whether `me` sees this entry. `true` shows it to everyone; a function
   * hides it from people who lack the permission its screen needs.
   */
  visible: (me: CurrentSpace["me"]) => boolean
  /** True when `visible` depends on permissions that may still be loading. */
  gated: boolean
}

/**
 * Members and the space settings are open to everyone: a member reads the
 * roster there and leaves the space from the settings. The roles screen is
 * only useful to someone who may read roles.
 */
export const NAV_ITEMS: readonly NavItem[] = [
  {
    to: "/app",
    label: "Início",
    icon: IconHome,
    visible: () => true,
    gated: false,
  },
  {
    to: "/settings/members",
    label: "Membros",
    icon: IconUsers,
    visible: () => true,
    gated: false,
  },
  {
    to: "/settings/roles",
    label: "Cargos",
    icon: IconShieldCheck,
    visible: (me) => can(me, "ac", "read"),
    gated: true,
  },
  {
    to: "/settings/space",
    label: "Configurações do espaço",
    icon: IconSettings,
    visible: () => true,
    gated: false,
  },
]

/** The page part of the breadcrumb, by pathname. */
export const PAGE_TITLES: Record<string, string> = {
  "/app": "Início",
  "/settings/members": "Membros",
  "/settings/roles": "Cargos",
  "/settings/space": "Configurações do espaço",
  "/account": "Conta",
}
