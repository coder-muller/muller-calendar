import { useEffect } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import type { EventPalette } from "api/spaces-shared"

import { api, apiErrorMessage, unwrap } from "@/lib/api"
import { spaceRequest } from "@/lib/calendar/queries"
import { queryKeys } from "@/lib/query-keys"
import { useCurrentSpace } from "@/lib/spaces/queries"
import type { CurrentSpace } from "@/lib/spaces/types"
import { useActiveSpaceId } from "@/lib/spaces/use-active-space-id"
import { toast } from "@/lib/toast"

const PALETTE_HINT_KEY = "event-palette:"

/** The palette this browser last saw for the space; storage may be blocked. */
function readHint(spaceId: string | null): EventPalette | undefined {
  if (spaceId === null) return undefined
  try {
    return localStorage.getItem(PALETTE_HINT_KEY + spaceId) === "vivid"
      ? "vivid"
      : undefined
  } catch {
    return undefined
  }
}

function writeHint(spaceId: string | null, palette: EventPalette) {
  if (spaceId === null) return
  try {
    if (palette === "vivid") {
      localStorage.setItem(PALETTE_HINT_KEY + spaceId, palette)
    } else localStorage.removeItem(PALETTE_HINT_KEY + spaceId)
  } catch {
    // A hint only: without it the colours settle when `current` arrives.
  }
}

/**
 * Puts the space's event palette on <html> (`data-event-palette`), where the
 * vivid tokens in globals.css take over. Soft is the default and leaves the
 * attribute off. Mounted once, in the app shell.
 *
 * While `current` loads, the palette this browser last saw for the space
 * stands in, so a vivid space's events never paint soft and then repaint.
 */
export function useApplyEventPalette() {
  const spaceId = useActiveSpaceId()
  const loaded = useCurrentSpace().data?.space.eventPalette
  const palette = loaded ?? readHint(spaceId)

  useEffect(() => {
    if (loaded) writeHint(spaceId, loaded)
  }, [spaceId, loaded])

  useEffect(() => {
    const root = document.documentElement
    if (palette === "vivid") root.dataset.eventPalette = palette
    else delete root.dataset.eventPalette
    return () => {
      delete root.dataset.eventPalette
    }
  }, [palette])
}

function withPalette(
  current: CurrentSpace | undefined,
  eventPalette: EventPalette
): CurrentSpace | undefined {
  return current && { ...current, space: { ...current.space, eventPalette } }
}

/**
 * Optimistic, like the holidays switch: the colours change with the press
 * and a refusal puts the old palette back with a toast. Everyone else in the
 * space gets the change through the realtime `space` event.
 */
export function useUpdateEventPalette() {
  const queryClient = useQueryClient()
  const spaceId = useActiveSpaceId()
  const key = queryKeys.current(spaceId)
  const mutationKey = ["appearance", "update", spaceId] as const
  // The current mutation counts itself while its callbacks run, so 1 means
  // that no newer one is queued behind it.
  const isLatest = () => queryClient.isMutating({ mutationKey }) <= 1

  return useMutation({
    mutationKey,
    scope: { id: `appearance-${spaceId}` },
    mutationFn: (eventPalette: EventPalette) =>
      unwrap(
        api.api.spaces.appearance.$put(
          { json: { eventPalette } },
          spaceRequest(spaceId)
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
    onSuccess: ({ eventPalette }) => {
      if (isLatest()) {
        queryClient.setQueryData<CurrentSpace>(key, (current) =>
          withPalette(current, eventPalette)
        )
      }
    },
    onError: (error, _palette, context) => {
      // A newer press already built on this one: it settles the cache itself.
      if (isLatest() && context?.previous) {
        const { previous } = context
        queryClient.setQueryData<CurrentSpace>(key, (current) =>
          withPalette(current, previous)
        )
      }
      toast.error(
        apiErrorMessage(
          error,
          "Não foi possível salvar as cores. Tente novamente."
        )
      )
    },
    onSettled: async () => {
      if (!isLatest()) return
      await queryClient.invalidateQueries({ queryKey: key })
    },
  })
}
