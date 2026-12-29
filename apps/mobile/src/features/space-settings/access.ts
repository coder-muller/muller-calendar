import type {
  MemberAccess,
  PermissionAction,
  PermissionResource,
} from "api/spaces-shared"
import {
  PRESET_LABEL,
  presetKeyOf,
  type Viewer,
} from "web/spaces/member-access"

/**
 * The member access rules are the web's own (`web/spaces/member-access`), so
 * both apps judge a change the same way. Only what the iOS screens need on
 * top lives here.
 */
export * from "web/spaces/member-access"

/** Whether `me` may do `action` on `resource` (the owner may do anything). */
export function can<R extends PermissionResource>(
  me: Viewer | undefined,
  resource: R,
  action: PermissionAction<R>
): boolean {
  if (!me) return false
  if (me.isOwner) return true
  const held: readonly string[] | undefined = me.permissions[resource]
  return held?.includes(action) ?? false
}

/** A list row's short label: "Básico", "Acesso total" or "Personalizado". */
export function presetLabelOf(access: MemberAccess): string {
  return PRESET_LABEL[presetKeyOf(access)]
}
