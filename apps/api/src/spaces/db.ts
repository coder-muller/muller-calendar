import { and, asc, eq, sql } from "drizzle-orm"

import { getDb } from "../db"
import { members, organizationRoles, sessions } from "../db/schema"
import { DEFAULT_ROLES, OWNER_ROLE, OWNER_ROLE_LABEL } from "./shared"

type Db = ReturnType<typeof getDb>
/** Either the pool or a transaction: both expose the same query builders. */
export type Executor = Db | Parameters<Parameters<Db["transaction"]>[0]>[0]

/** Every space starts with the Administrador and Membro roles. */
export async function insertDefaultRoles(
  executor: Executor,
  organizationId: string
) {
  const now = new Date()
  await executor
    .insert(organizationRoles)
    .values(
      DEFAULT_ROLES.map((role) => ({
        id: crypto.randomUUID(),
        organizationId,
        role: role.key,
        label: role.label,
        permission: JSON.stringify(role.permissions),
        createdAt: now,
        updatedAt: now,
      }))
    )
    .onConflictDoNothing()
}

export async function isMember(
  executor: Executor,
  organizationId: string,
  userId: string
) {
  const [row] = await executor
    .select({ id: members.id })
    .from(members)
    .where(
      and(
        eq(members.organizationId, organizationId),
        eq(members.userId, userId)
      )
    )
    .limit(1)
  return row !== undefined
}

/** The space a user lands in when none is active: their oldest membership. */
export async function findOldestSpaceId(
  executor: Executor,
  userId: string
): Promise<string | null> {
  const [row] = await executor
    .select({ organizationId: members.organizationId })
    .from(members)
    .where(eq(members.userId, userId))
    .orderBy(asc(members.createdAt))
    .limit(1)
  return row?.organizationId ?? null
}

/**
 * Sessions that still point at a space the user left (or that no longer
 * exists) fall back to the user's oldest remaining membership, or to none.
 * Without it the next request would carry a dangling active space.
 */
export async function repairActiveSpace(
  executor: Executor,
  organizationId: string,
  userId?: string
) {
  const oldestMembership = sql`(
    select ${members.organizationId} from ${members}
    where ${members.userId} = ${sessions.userId}
    order by ${members.createdAt} asc
    limit 1
  )`

  await executor
    .update(sessions)
    .set({ activeOrganizationId: oldestMembership })
    .where(
      and(
        eq(sessions.activeOrganizationId, organizationId),
        userId ? eq(sessions.userId, userId) : undefined
      )
    )
}

/**
 * What a role key reads as for people: the stored label, or for the owner the
 * space's own name for it ("Dono" until the space renames it).
 */
export function displayRoleLabel(
  key: string,
  label: string | null | undefined,
  ownerLabel?: string | null
) {
  if (key === OWNER_ROLE) return ownerLabel?.trim() || OWNER_ROLE_LABEL
  return label?.trim() || key
}
