import {
  setupExpoFocusManager,
  setupExpoOnlineManager,
} from "@better-auth/expo/client"
import { focusManager, onlineManager, QueryClient } from "@tanstack/react-query"
import type {
  PersistedClient,
  Persister,
} from "@tanstack/react-query-persist-client"
import { AppState } from "react-native"
import * as Network from "expo-network"

import { isApiError } from "./api"
import { cacheStorage } from "./storage"

const STALE_TIME_MS = 30_000
/** Days the offline copy is trusted: older than this, the app waits for the network. */
export const PERSIST_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000

/** A 4xx answers the same way again; only a flaky network or a 5xx is retried. */
function shouldRetry(failureCount: number, error: unknown) {
  if (isApiError(error) && error.status >= 400 && error.status < 500) {
    return false
  }
  return failureCount < 2
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: STALE_TIME_MS,
      // Kept long enough to be persisted and shown offline next launch.
      gcTime: PERSIST_MAX_AGE_MS,
      retry: shouldRetry,
      // Offline: show what is cached, refetch once the network is back.
      networkMode: "offlineFirst",
    },
    // "online" would hold a save made without a network until it came back: the
    // spinner never ends, and the change lands later with nobody looking.
    mutations: { retry: false, networkMode: "always" },
  },
})

let wired = false

/** Refetch on return to the app and when the network comes back. */
export function wireQueryLifecycle() {
  if (wired) return
  wired = true
  focusManager.setEventListener((setFocused) => {
    const subscription = AppState.addEventListener("change", (state) =>
      setFocused(state === "active")
    )
    return () => subscription.remove()
  })
  onlineManager.setEventListener((setOnline) => {
    const subscription = Network.addNetworkStateListener((state) =>
      setOnline(
        state.isConnected !== false && state.isInternetReachable !== false
      )
    )
    return () => subscription.remove()
  })
  // better-auth's own client follows the same signals.
  setupExpoFocusManager()
  setupExpoOnlineManager()
}

const CACHE_KEY = "react-query"
const WRITE_THROTTLE_MS = 1000

let pending: PersistedClient | null = null
let timer: ReturnType<typeof setTimeout> | null = null

function flush() {
  timer = null
  if (!pending) return
  cacheStorage().set(CACHE_KEY, JSON.stringify(pending))
  pending = null
}

/**
 * A failed refresh belongs to the launch it happened in: the next one starts
 * from the data and its age, and finds out by itself if the network is back.
 */
function withoutFailures(client: PersistedClient): PersistedClient {
  return {
    ...client,
    clientState: {
      ...client.clientState,
      queries: client.clientState.queries.map((query) =>
        query.state.status === "error"
          ? {
              ...query,
              state: {
                ...query.state,
                status: "success",
                error: null,
                fetchFailureCount: 0,
                fetchFailureReason: null,
              },
            }
          : query
      ),
    },
  }
}

/** The query cache on the encrypted MMKV store, written at most once a second. */
export const persister: Persister = {
  persistClient(client) {
    pending = withoutFailures(client)
    timer ??= setTimeout(flush, WRITE_THROTTLE_MS)
  },
  restoreClient() {
    const raw = cacheStorage().getString(CACHE_KEY)
    if (!raw) return undefined
    try {
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- written by `persistClient` above, from this same type
      return JSON.parse(raw) as PersistedClient
    } catch {
      cacheStorage().remove(CACHE_KEY)
      return undefined
    }
  },
  removeClient() {
    pending = null
    if (timer) clearTimeout(timer)
    timer = null
    cacheStorage().remove(CACHE_KEY)
  },
}

/** Sign-out: nothing of this account may stay in memory or on disk. */
export async function forgetEverything() {
  await queryClient.cancelQueries()
  queryClient.clear()
  await persister.removeClient()
}
