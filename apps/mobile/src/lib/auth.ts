import { expoClient } from "@better-auth/expo/client"
import { ac, memberRole, owner } from "api/spaces-shared"
import {
  emailOTPClient,
  inferAdditionalFields,
  organizationClient,
} from "better-auth/client/plugins"
import { createAuthClient } from "better-auth/react"
import * as SecureStore from "expo-secure-store"

import { API_URL, APP_SCHEME } from "./config"

/**
 * Keychain items readable after the first unlock (so a background refresh
 * works) and never migrated to another device or into a backup.
 */
const KEYCHAIN = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
} satisfies SecureStore.SecureStoreOptions

const keychain = {
  getItem: (key: string) => SecureStore.getItem(key, KEYCHAIN),
  getItemAsync: (key: string) => SecureStore.getItemAsync(key, KEYCHAIN),
  setItem: (key: string, value: string) =>
    SecureStore.setItem(key, value, KEYCHAIN),
  setItemAsync: (key: string, value: string) =>
    SecureStore.setItemAsync(key, value, KEYCHAIN),
}

/**
 * The same client as the web app's, plus the Expo plugin: the session cookie
 * lives in the Keychain (SecureStore, this device only, after first unlock)
 * and is sent by hand on every request, since React Native has no cookie jar
 * we control. The session is cached there too, so the app opens signed in
 * without a network round trip.
 */
export const authClient = createAuthClient({
  baseURL: API_URL,
  plugins: [
    expoClient({
      scheme: APP_SCHEME,
      storagePrefix: APP_SCHEME,
      storage: keychain,
    }),
    inferAdditionalFields({
      user: { role: { type: "string", required: false, input: false } },
    }),
    emailOTPClient(),
    organizationClient({ ac, roles: { owner, member: memberRole } }),
  ],
})

export type Session = typeof authClient.$Infer.Session

export function getActiveSpaceId(
  session: Session | null | undefined
): string | null {
  return session?.session.activeOrganizationId ?? null
}
