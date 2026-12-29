import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client"
import { Stack } from "expo-router"
import { useEffect } from "react"

import { ToastProvider } from "@/components/toast"
import { Onboarding } from "@/features/spaces/onboarding"
import { useRefreshSpaces } from "@/features/spaces/api"
import { setBelievedSpaceId, setSpaceChangedHandler } from "@/lib/api"
import { authClient, getActiveSpaceId } from "@/lib/auth"
import { PERSIST_MAX_AGE_MS, persister, queryClient } from "@/lib/query"

/**
 * Only queries about spaces and the account are kept on disk; everything
 * else (searches, histories) is cheap to ask again.
 */
const PERSISTED_ROOTS = new Set(["space", "spaces", "invitations"])

/**
 * The signed-in app. The query cache is restored from the encrypted store
 * (keyed to this user, so another account never sees it) before the first
 * fetch, which is what makes the calendar open instantly and offline.
 */
export default function AppLayout() {
  const { data: session } = authClient.useSession()
  const userId = session?.user.id ?? "none"

  return (
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{
        persister,
        maxAge: PERSIST_MAX_AGE_MS,
        buster: userId,
        dehydrateOptions: {
          // Not only the ones that last succeeded: a refresh that fails keeps
          // its data, and dropping it here would empty the offline copy.
          shouldDehydrateQuery: (query) =>
            query.state.data !== undefined &&
            PERSISTED_ROOTS.has(String(query.queryKey[0])),
        },
      }}
    >
      <SpaceGate />
    </PersistQueryClientProvider>
  )
}

function SpaceGate() {
  const { data: session } = authClient.useSession()
  const spaceId = getActiveSpaceId(session)
  const refresh = useRefreshSpaces()

  // Every /api/spaces/* call names the space this screen shows; the server
  // answers 409 when the session moved on, and that refreshes everything.
  setBelievedSpaceId(spaceId)
  useEffect(() => {
    setSpaceChangedHandler(() => void refresh())
    return () => setSpaceChangedHandler(null)
  }, [refresh])

  if (!spaceId) return <Onboarding />

  return (
    <ToastProvider>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen
          name="event/[id]"
          options={{
            presentation: "formSheet",
            sheetAllowedDetents: [0.55, 1],
            sheetGrabberVisible: true,
            sheetCornerRadius: 24,
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="event/edit"
          options={{
            presentation: "modal",
            headerShown: true,
            title: "Novo evento",
          }}
        />
      </Stack>
    </ToastProvider>
  )
}
