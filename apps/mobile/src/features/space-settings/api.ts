import {
  hashKey,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query"
import type { CalendarColor, CalendarVisibility } from "api/calendar-shared"
import type { HolidayCategory } from "api/holidays"
import type {
  AccessPresetKey,
  EventPalette,
  MemberAccess,
} from "api/spaces-shared"
import { useCallback, useEffect, useRef, useState } from "react"
import type { Calendar } from "web/calendar/types"

import {
  useActiveSpaceId,
  useCurrentSpace,
  useRefreshSpaces,
} from "@/features/spaces/api"
import { api, errorMessage, SPACE_HEADER, unwrap, unwrapAuth } from "@/lib/api"
import { authClient } from "@/lib/auth"
import { queryKeys } from "@/lib/query-keys"

/** Names the space a request is about, so a switch never caches A's answer under B. */
function pinned(spaceId: string | null) {
  return spaceId ? { headers: { [SPACE_HEADER]: spaceId } } : {}
}

// ------------------------------------------------------------------ reads

function fetchMembers(spaceId: string | null) {
  return unwrap(api.api.spaces.members.$get({}, pinned(spaceId)))
}

export type SpaceMembers = Awaited<ReturnType<typeof fetchMembers>>
export type SpaceMember = SpaceMembers["members"][number]
export type SpaceInvitation = SpaceMembers["invitations"][number]
export type CurrentSpace = NonNullable<
  ReturnType<typeof useCurrentSpace>["data"]
>

/** Members (with their access) and pending invitations of the active space. */
export function useSpaceMembers() {
  const spaceId = useActiveSpaceId()
  return useQuery({
    queryKey: queryKeys.members(spaceId),
    queryFn: () => fetchMembers(spaceId),
    enabled: spaceId !== null,
  })
}

type HolidaySettings = { enabled: boolean; categories: HolidayCategory[] }

export function useHolidaySettings() {
  const spaceId = useActiveSpaceId()
  return useQuery({
    queryKey: queryKeys.holidays(spaceId),
    queryFn: (): Promise<HolidaySettings> =>
      unwrap(api.api.spaces.holidays.$get({}, pinned(spaceId))),
    enabled: spaceId !== null,
  })
}

// ---------------------------------------------------------- invalidations

/** What a membership change refreshes: the list, my rights, calendars, events. */
function useInvalidateMembers() {
  const queryClient = useQueryClient()
  const spaceId = useActiveSpaceId()
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.members(spaceId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.current(spaceId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.calendars(spaceId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.events(spaceId) }),
      queryClient.invalidateQueries({
        queryKey: queryKeys.eventSearches(spaceId),
      }),
    ])
}

/** An invitation only changes the members query (it carries the invitations). */
function useInvalidateInvitations() {
  const queryClient = useQueryClient()
  const spaceId = useActiveSpaceId()
  return () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.members(spaceId) })
}

// ------------------------------------------------------------ invitations

/**
 * Invites up to MAX_INVITE_EMAILS e-mails with one starting access. Resolves
 * with one result per e-mail: a partial success is still a resolved call.
 */
export function useInviteMembers() {
  const invalidate = useInvalidateInvitations()
  const spaceId = useActiveSpaceId()
  return useMutation({
    mutationFn: async (input: { emails: string[]; preset: AccessPresetKey }) =>
      (
        await unwrap(
          api.api.spaces.invitations.$post({ json: input }, pinned(spaceId))
        )
      ).results,
    onSuccess: () => invalidate(),
  })
}

/** Renews the expiry and sends the e-mail again. */
export function useResendInvitation() {
  const invalidate = useInvalidateInvitations()
  const spaceId = useActiveSpaceId()
  return useMutation({
    mutationFn: (input: { invitationId: string }) =>
      unwrap(
        api.api.spaces.invitations[":id"].resend.$post(
          { param: { id: input.invitationId } },
          pinned(spaceId)
        )
      ),
    onSuccess: () => invalidate(),
  })
}

export function useCancelInvitation() {
  const invalidate = useInvalidateInvitations()
  const spaceId = useActiveSpaceId()
  return useMutation({
    mutationFn: (input: { invitationId: string }) =>
      unwrap(
        api.api.spaces.invitations[":id"].$delete(
          { param: { id: input.invitationId } },
          pinned(spaceId)
        )
      ),
    onSuccess: () => invalidate(),
  })
}

// ---------------------------------------------------------------- members

export function useRemoveMember() {
  const invalidate = useInvalidateMembers()
  const spaceId = useActiveSpaceId()
  return useMutation({
    mutationFn: (input: { memberId: string }) =>
      unwrap(
        api.api.spaces.members[":memberId"].$delete(
          { param: { memberId: input.memberId } },
          pinned(spaceId)
        )
      ),
    onSuccess: () => invalidate(),
  })
}

type SaveChain = {
  /** The last access the server confirmed: where a failure rolls back to. */
  confirmed: MemberAccess
  /** The newest wanted access, not sent yet. */
  queued: MemberAccess | null
  /** The newest access shown: what a refetch landing mid-chain must keep. */
  wanted: MemberAccess
  running: boolean
}

function sameAccess(a: MemberAccess | null, b: MemberAccess): boolean {
  return a !== null && JSON.stringify(a) === JSON.stringify(b)
}

function showAccess(
  queryClient: QueryClient,
  key: readonly unknown[],
  memberId: string,
  access: MemberAccess
) {
  queryClient.setQueryData<SpaceMembers>(key, (data) =>
    data
      ? {
          ...data,
          members: data.members.map((member) =>
            member.id === memberId ? { ...member, access } : member
          ),
        }
      : data
  )
}

/**
 * Changes save the moment they are made (as on the web): the new access shows
 * at once, saves of one member go out one at a time and only the newest wanted
 * state follows one in flight, so rapid toggles never race. A failure rolls
 * back to the last confirmed access and `error` says why.
 */
export function useUpdateMemberAccess() {
  const queryClient = useQueryClient()
  const spaceId = useActiveSpaceId()
  const chains = useRef(new Map<string, SaveChain>())
  const [saved, setSaved] = useState<Record<string, number>>({})
  const [error, setError] = useState<string | null>(null)

  // A refetch landing mid-chain would bring back the access from before it:
  // the newest wanted one is put back over it.
  useEffect(() => {
    const key = queryKeys.members(spaceId)
    const hash = hashKey(key)
    return queryClient.getQueryCache().subscribe((event) => {
      if (event.type !== "updated" || event.action.type !== "success") return
      if (event.query.queryHash !== hash || chains.current.size === 0) return
      const data = queryClient.getQueryData<SpaceMembers>(key)
      for (const [memberId, chain] of chains.current) {
        const shown = data?.members.find((member) => member.id === memberId)
        if (shown && !sameAccess(shown.access, chain.wanted)) {
          showAccess(queryClient, key, memberId, chain.wanted)
        }
      }
    })
  }, [queryClient, spaceId])

  const update = useCallback(
    async (memberId: string, next: MemberAccess) => {
      const key = queryKeys.members(spaceId)
      setError(null)

      async function drain(chain: SaveChain) {
        chain.running = true
        try {
          while (chain.queued) {
            const sending = chain.queued
            chain.queued = null
            try {
              // Saves of one member must go out one after another.
              // oxlint-disable-next-line eslint/no-await-in-loop -- sequential on purpose
              await unwrap(
                api.api.spaces.members[":memberId"].access.$put(
                  {
                    param: { memberId },
                    json: {
                      permissions: sending.permissions,
                      calendarAccess: sending.calendarAccess,
                    },
                  },
                  pinned(spaceId)
                )
              )
              chain.confirmed = sending
            } catch (failure) {
              chain.queued = null
              chain.wanted = chain.confirmed
              showAccess(queryClient, key, memberId, chain.confirmed)
              setError(
                errorMessage(
                  failure,
                  "Não foi possível salvar o acesso. Tente novamente."
                )
              )
              return
            }
          }
          setSaved((current) => ({
            ...current,
            [memberId]: (current[memberId] ?? 0) + 1,
          }))
        } finally {
          chain.running = false
          chains.current.delete(memberId)
          // The server may have sanitized what was sent: read it back.
          void queryClient.invalidateQueries({ queryKey: key })
        }
      }

      await queryClient.cancelQueries({ queryKey: key })

      let chain = chains.current.get(memberId)
      if (!chain) {
        const current = queryClient
          .getQueryData<SpaceMembers>(key)
          ?.members.find((member) => member.id === memberId)?.access
        if (!current) return
        chain = {
          confirmed: current,
          queued: null,
          wanted: current,
          running: false,
        }
        chains.current.set(memberId, chain)
      }

      chain.wanted = next
      showAccess(queryClient, key, memberId, next)
      chain.queued = next
      if (!chain.running) void drain(chain)
    },
    [queryClient, spaceId]
  )

  return {
    update,
    error,
    savedVersion: (memberId: string) => saved[memberId] ?? 0,
  }
}

/**
 * Makes `nextSpaceId` the active space, or none. The server already moved
 * the session when it could; this makes the result certain.
 */
async function activate(nextSpaceId: string | null) {
  await unwrapAuth(
    authClient.organization.setActive({ organizationId: nextSpaceId })
  )
}

/** Runs `done` on the server, then activates the next space and refreshes, whatever happens. */
async function thenActivate(
  nextSpaceId: string | null,
  refresh: () => Promise<void>
) {
  try {
    await activate(nextSpaceId)
  } catch {
    // Done on the server: a failed switch must not read as a failure. The
    // refresh below and the space gate recover.
  } finally {
    await refresh()
  }
}

/** Leaves the active space (never its owner, who must transfer it first). */
export function useLeaveSpace() {
  const refresh = useRefreshSpaces()
  const spaceId = useActiveSpaceId()
  return useMutation({
    mutationFn: async () => {
      const result = await unwrap(
        api.api.spaces.leave.$post({}, pinned(spaceId))
      )
      await thenActivate(result.nextSpaceId, refresh)
      return result
    },
  })
}

/** Deletes the active space (owner only) after the e-mailed code. */
export function useDeleteSpace() {
  const refresh = useRefreshSpaces()
  const spaceId = useActiveSpaceId()
  return useMutation({
    mutationFn: async (input: { confirmName: string; code: string }) => {
      const result = await unwrap(
        api.api.spaces.current.$delete({ json: input }, pinned(spaceId))
      )
      await thenActivate(result.nextSpaceId, refresh)
      return result
    },
  })
}

/** Hands the active space to another member after the e-mailed code. */
export function useTransferOwnership() {
  const refresh = useRefreshSpaces()
  const spaceId = useActiveSpaceId()
  return useMutation({
    mutationFn: async (input: {
      memberId: string
      after: { type: "full" } | { type: "leave" }
      code: string
    }) => {
      const result = await unwrap(
        api.api.spaces["transfer-ownership"].$post(
          { json: input },
          pinned(spaceId)
        )
      )
      if (result.left) await thenActivate(result.nextSpaceId, refresh)
      else await refresh()
      return result
    },
  })
}

// -------------------------------------------------------- space settings

/** Name of the active space (needs `organization.update`). */
export function useUpdateSpaceName() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { name: string }) =>
      unwrapAuth(authClient.organization.update({ data: input })),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.spaceScope }),
        queryClient.invalidateQueries({ queryKey: queryKeys.mySpaces }),
      ]),
  })
}

/** Renames the owner's position (owner only); it shows across the space. */
export function useRenameOwnerLabel() {
  const queryClient = useQueryClient()
  const spaceId = useActiveSpaceId()
  return useMutation({
    mutationFn: async (input: { label: string }) =>
      (
        await unwrap(
          api.api.spaces["owner-label"].$patch({ json: input }, pinned(spaceId))
        )
      ).ownerLabel,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.spaceScope }),
  })
}

function withPalette(
  current: CurrentSpace | undefined,
  eventPalette: EventPalette
): CurrentSpace | undefined {
  return current && { ...current, space: { ...current.space, eventPalette } }
}

/**
 * Optimistic: the colours change with the press; a refusal puts the old
 * palette back and `error` says why. One request at a time, in press order.
 */
export function useUpdateEventPalette() {
  const queryClient = useQueryClient()
  const spaceId = useActiveSpaceId()
  const key = queryKeys.current(spaceId)
  const mutationKey = ["appearance", "update", spaceId] as const
  // The running mutation counts itself, so 1 means none is queued behind it.
  const isLatest = () => queryClient.isMutating({ mutationKey }) <= 1

  return useMutation({
    mutationKey,
    scope: { id: `appearance-${spaceId}` },
    mutationFn: (eventPalette: EventPalette) =>
      unwrap(
        api.api.spaces.appearance.$put(
          { json: { eventPalette } },
          pinned(spaceId)
        )
      ),
    onMutate: async (eventPalette) => {
      await queryClient.cancelQueries({ queryKey: key })
      const previous =
        queryClient.getQueryData<CurrentSpace>(key)?.space.eventPalette
      queryClient.setQueryData<CurrentSpace>(key, (current) =>
        withPalette(current, eventPalette)
      )
      return { previous }
    },
    onError: (_error, _palette, context) => {
      if (isLatest() && context?.previous) {
        const { previous } = context
        queryClient.setQueryData<CurrentSpace>(key, (current) =>
          withPalette(current, previous)
        )
      }
    },
    onSettled: async () => {
      if (isLatest()) await queryClient.invalidateQueries({ queryKey: key })
    },
  })
}

/** Optimistic, like the palette; the holidays calendar and its events follow. */
export function useUpdateHolidaySettings() {
  const queryClient = useQueryClient()
  const spaceId = useActiveSpaceId()
  const key = queryKeys.holidays(spaceId)
  const mutationKey = ["holidays", "update", spaceId] as const
  const isLatest = () => queryClient.isMutating({ mutationKey }) <= 1

  return useMutation({
    mutationKey,
    scope: { id: `holidays-${spaceId}` },
    mutationFn: (input: HolidaySettings): Promise<HolidaySettings> =>
      unwrap(api.api.spaces.holidays.$put({ json: input }, pinned(spaceId))),
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: key })
      const previous = queryClient.getQueryData<HolidaySettings>(key)
      queryClient.setQueryData<HolidaySettings>(key, input)
      return { previous }
    },
    onSuccess: (saved) => {
      if (isLatest()) queryClient.setQueryData<HolidaySettings>(key, saved)
    },
    onError: (_error, _input, context) => {
      if (isLatest() && context?.previous) {
        queryClient.setQueryData<HolidaySettings>(key, context.previous)
      }
    },
    onSettled: async () => {
      if (!isLatest()) return
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: key }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.calendars(spaceId),
        }),
        queryClient.invalidateQueries({ queryKey: queryKeys.events(spaceId) }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.eventSearches(spaceId),
        }),
      ])
    },
  })
}

// -------------------------------------------------------------- calendars

export function useCreateCalendar() {
  const queryClient = useQueryClient()
  const spaceId = useActiveSpaceId()
  return useMutation({
    mutationFn: async (input: {
      name: string
      color: CalendarColor
      visibility: CalendarVisibility
    }) =>
      (
        await unwrap(
          api.api.spaces.calendars.$post({ json: input }, pinned(spaceId))
        )
      ).calendar,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.calendars(spaceId) }),
  })
}

export function useUpdateCalendar() {
  const queryClient = useQueryClient()
  const spaceId = useActiveSpaceId()
  return useMutation({
    mutationFn: async (input: {
      id: string
      name?: string
      color?: CalendarColor
    }) => {
      const { id, ...json } = input
      return (
        await unwrap(
          api.api.spaces.calendars[":id"].$patch(
            { param: { id }, json },
            pinned(spaceId)
          )
        )
      ).calendar
    },
    // A calendar's name and colour show on every event; its name is searchable.
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({
          queryKey: queryKeys.calendars(spaceId),
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.eventSearches(spaceId),
        }),
      ]),
  })
}

/** Fails with `CALENDAR_LAST_SHARED`; its events go with it. */
export function useDeleteCalendar() {
  const queryClient = useQueryClient()
  const spaceId = useActiveSpaceId()
  return useMutation({
    mutationFn: (input: { id: string }) =>
      unwrap(
        api.api.spaces.calendars[":id"].$delete(
          { param: { id: input.id } },
          pinned(spaceId)
        )
      ),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({
          queryKey: queryKeys.calendars(spaceId),
        }),
        queryClient.invalidateQueries({ queryKey: queryKeys.events(spaceId) }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.eventSearches(spaceId),
        }),
      ]),
  })
}

/**
 * Personal: shows or hides a calendar for me only. Optimistic, rolled back
 * for that calendar alone, one request at a time in press order.
 */
export function useSetCalendarHidden() {
  const queryClient = useQueryClient()
  const spaceId = useActiveSpaceId()
  const key = queryKeys.calendars(spaceId)

  function setHidden(id: string, hidden: boolean) {
    queryClient.setQueryData<Calendar[]>(key, (calendars) =>
      calendars?.map((calendar) =>
        calendar.id === id ? { ...calendar, hidden } : calendar
      )
    )
  }

  return useMutation({
    scope: { id: `calendar-visibility:${spaceId}` },
    mutationFn: (input: { id: string; hidden: boolean }) =>
      unwrap(
        api.api.spaces.calendars[":id"].hidden.$put(
          { param: { id: input.id }, json: { hidden: input.hidden } },
          pinned(spaceId)
        )
      ),
    onMutate: async ({ id, hidden }) => {
      await queryClient.cancelQueries({ queryKey: key })
      const previous = queryClient
        .getQueryData<Calendar[]>(key)
        ?.find((calendar) => calendar.id === id)?.hidden
      setHidden(id, hidden)
      return { previous }
    },
    onError: (_error, { id }, context) => {
      if (context?.previous !== undefined) setHidden(id, context.previous)
    },
    // Hidden calendars are left out of a search by the server.
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: key }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.eventSearches(spaceId),
        }),
      ]),
  })
}
