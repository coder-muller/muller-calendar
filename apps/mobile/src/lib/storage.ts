import { getRandomBytes } from "expo-crypto"
import * as SecureStore from "expo-secure-store"
import { createMMKV, type MMKV } from "react-native-mmkv"

const KEY_NAME = "mullercalendar_cache_key"
const KEYCHAIN = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
} satisfies SecureStore.SecureStoreOptions

/** 32 hex characters (16 random bytes): the length AES-256 in MMKV takes. */
function newKey(): string {
  return Array.from(getRandomBytes(16), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("")
}

let cache: MMKV | null = null

/**
 * The offline cache (calendars, events, members). AES-encrypted with a key
 * that only lives in the Keychain (this device, after first unlock), on top
 * of iOS data protection, so a backup or a copied container is unreadable.
 */
export function cacheStorage(): MMKV {
  if (cache) return cache
  let key = SecureStore.getItem(KEY_NAME, KEYCHAIN)
  if (!key) {
    key = newKey()
    SecureStore.setItem(KEY_NAME, key, KEYCHAIN)
  }
  cache = createMMKV({
    id: "query-cache",
    encryptionKey: key,
    encryptionType: "AES-256",
  })
  return cache
}
