import { getRandomValues } from "expo-crypto"

/**
 * Hermes has no Web Crypto. Shared code (e.g. the space logo seed) calls
 * `crypto.getRandomValues`; this backs it with the OS's secure generator.
 */
const scope = globalThis as { crypto?: { getRandomValues?: unknown } }
if (typeof scope.crypto?.getRandomValues !== "function") {
  scope.crypto = { ...scope.crypto, getRandomValues }
}
