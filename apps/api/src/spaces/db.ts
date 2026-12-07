import { and, asc, eq, sql } from "drizzle-orm"

import { getDb } from "../db"
import { members, organizations, sessions } from "../db/schema"
import { OWNER_ROLE_LABEL } from "./shared"

type Db = ReturnType<typeof getDb>
/** Either the pool or a transaction: both expose the same query builders. */
export type Executor = Db | Parameters<Parameters<Db["transaction"]>[0]>[0]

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

/** What the space calls its owner position ("Dono" until it renames it). */
export function ownerLabelOf(label: string | null | undefined) {
  return label?.trim() || OWNER_ROLE_LABEL
}

export async function loadOwnerLabel(
  executor: Executor,
  organizationId: string
) {
  const [row] = await executor
    .select({ label: organizations.ownerRoleLabel })
    .from(organizations)
    .where(eq(organizations.id, organizationId))
    .limit(1)
  return ownerLabelOf(row?.label)
}
