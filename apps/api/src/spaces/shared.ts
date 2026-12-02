import { createAccessControl } from "better-auth/plugins/access"

/**
 * Shared by the API and the web (`api/spaces-shared`): the server enforces
 * these rules and the client mirrors them, so this file must never import
 * anything server-only.
 */

/**
 * Everything a member can be allowed to do in a space. Roles are built from
 * these actions only; a feature that needs a new permission adds it here and
 * to `PERMISSION_CATALOG`.
 */
export const statement = {
  organization: ["update", "delete"],
  member: ["update", "delete"],
  invitation: ["create", "cancel"],
  // Roles: better-auth's dynamic access control checks this resource.
  ac: ["create", "read", "update", "delete"],
} as const

export type PermissionResource = keyof typeof statement

/** The resources in catalog order (a test keeps it in step with `statement`). */
export const PERMISSION_RESOURCES = [
  "organization",
  "member",
  "invitation",
  "ac",
] as const satisfies readonly PermissionResource[]

export type PermissionAction<
  R extends PermissionResource = PermissionResource,
> = (typeof statement)[R][number]

/** A role's permissions: for each resource, the actions it allows. */
export type RolePermissions = {
  [R in PermissionResource]?: PermissionAction<R>[]
}

export const ac = createAccessControl(statement)

/** Every action of the catalog: the owner's permissions. */
export const ALL_PERMISSIONS: RolePermissions = {
  organization: [...statement.organization],
  member: [...statement.member],
  invitation: [...statement.invitation],
  ac: [...statement.ac],
}

/** The only role fixed in code; every other role lives in `organization_roles`. */
export const owner = ac.newRole(ALL_PERMISSIONS)

export const OWNER_ROLE = "owner"
export const OWNER_ROLE_LABEL = "Dono"

export type DefaultRoleDefinition = {
  key: string
  label: string
  permissions: RolePermissions
}

/**
 * The roles every space starts with, editable afterwards. Their keys stay
 * `admin` and `member` so memberships keep pointing at them.
 */
export const DEFAULT_ROLES: readonly DefaultRoleDefinition[] = [
  {
    key: "admin",
    label: "Administrador",
    permissions: {
      organization: ["update"],
      member: ["update", "delete"],
      invitation: ["create", "cancel"],
      ac: ["create", "read", "update", "delete"],
    },
  },
  {
    key: "member",
    label: "Membro",
    permissions: {},
  },
]

export const DEFAULT_ROLE_KEYS: readonly string[] = DEFAULT_ROLES.map(
  (role) => role.key
)

/** The role an invitation gets when none is picked. */
export const DEFAULT_MEMBER_ROLE = "member"

export type PermissionCatalogEntry = {
  resource: PermissionResource
  label: string
  actions: { action: string; label: string; description: string }[]
}

/** pt-BR copy for the permission picker. */
export const PERMISSION_CATALOG: readonly PermissionCatalogEntry[] = [
  {
    resource: "organization",
    label: "Espaço",
    actions: [
      {
        action: "update",
        label: "Editar o espaço",
        description: "Alterar o nome e o logo do espaço.",
      },
      {
        action: "delete",
        label: "Excluir o espaço",
        description: "Excluir o espaço e tudo o que há nele.",
      },
    ],
  },
  {
    resource: "member",
    label: "Membros",
    actions: [
      {
        action: "update",
        label: "Alterar cargos",
        description: "Trocar o cargo de outros membros.",
      },
      {
        action: "delete",
        label: "Remover membros",
        description: "Tirar membros do espaço.",
      },
    ],
  },
  {
    resource: "invitation",
    label: "Convites",
    actions: [
      {
        action: "create",
        label: "Convidar pessoas",
        description: "Enviar convites para entrar no espaço.",
      },
      {
        action: "cancel",
        label: "Cancelar convites",
        description: "Cancelar convites que ainda estão pendentes.",
      },
    ],
  },
  {
    resource: "ac",
    label: "Cargos",
    actions: [
      {
        action: "create",
        label: "Criar cargos",
        description: "Criar novos cargos com um conjunto de permissões.",
      },
      {
        action: "read",
        label: "Ver cargos",
        description: "Ver os cargos do espaço e suas permissões.",
      },
      {
        action: "update",
        label: "Editar cargos",
        description: "Alterar o nome e as permissões de um cargo.",
      },
      {
        action: "delete",
        label: "Excluir cargos",
        description: "Excluir cargos que ninguém usa.",
      },
    ],
  },
]

export const INVITATION_EXPIRES_IN_DAYS = 7
export const MAX_INVITE_EMAILS = 20
export const CONFIRMATION_CODE_LENGTH = 6

/** How many custom roles a space can hold (the owner role aside). */
export const MAXIMUM_ROLES_PER_SPACE = 20

export const ROLE_LABEL_MIN = 2
export const ROLE_LABEL_MAX = 40

/**
 * Whether `actor` may hand out `target`: it asks for nothing the actor lacks.
 * The owner is checked by callers before this (it holds everything anyway).
 */
export function canGrant(
  actor: RolePermissions,
  target: RolePermissions
): boolean {
  // Looked up by name so an unknown resource in `target` simply finds nothing.
  const held: Record<string, readonly string[] | undefined> = actor
  return Object.entries(target).every(([resource, actions]) =>
    (actions ?? []).every((action) => held[resource]?.includes(action) === true)
  )
}

/**
 * Space logos: DiceBear "slice" on a near-black tile with neon slices. Only
 * the seed varies, so every space gets its own mark in one shared style.
 */
const SPACE_LOGO_BASE =
  "https://api.dicebear.com/11.x/slice/svg?backgroundColor=0f0f12&bodyColor=ff2e88,00e5ff,7cff00,ffe600,ff6a00,b400ff"

export function spaceLogoUrl(seed: string): string {
  return `${SPACE_LOGO_BASE}&seed=${encodeURIComponent(seed)}`
}

/** A short random seed, like DiceBear's own examples (e.g. "fulvs24d"). */
export function randomLogoSeed(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8))
  return Array.from(bytes, (byte) => (byte % 36).toString(36)).join("")
}
