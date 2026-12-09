import { getRandomValues } from "expo-crypto"

/**
 * What Hermes lacks and the code shared with the web uses. Each one is only
 * installed when missing, so a Hermes that grows it takes over.
 */

// Web Crypto: the space logo seed calls `crypto.getRandomValues`; this backs
// it with the OS's secure generator.
const scope = globalThis as { crypto?: { getRandomValues?: unknown } }
if (typeof scope.crypto?.getRandomValues !== "function") {
  scope.crypto = { ...scope.crypto, getRandomValues }
}

// ES2023 `toSorted` (template ordering, event lists): sorts a copy.
function toSorted<T>(this: T[], compare?: (a: T, b: T) => number) {
  // oxlint-disable-next-line unicorn/no-array-sort -- this IS toSorted: the copy is what gets sorted
  return [...this].sort(compare)
}
if (typeof Array.prototype.toSorted !== "function") {
  // oxlint-disable-next-line eslint/no-extend-native -- a spec polyfill, installed only where the engine lacks it
  Object.defineProperty(Array.prototype, "toSorted", {
    configurable: true,
    writable: true,
    value: toSorted,
  })
}

// `Intl.ListFormat` (recurrence copy: "segunda, quarta e sexta"). Only the
// long conjunction/disjunction the shared copy uses, in pt-BR.
type ListOptions = { type?: "conjunction" | "disjunction" | "unit" }
if (typeof Intl.ListFormat !== "function") {
  class ListFormat {
    readonly #word: string
    constructor(_locale?: string, options: ListOptions = {}) {
      this.#word = options.type === "disjunction" ? "ou" : "e"
    }
    format(items: Iterable<string>): string {
      const list = [...items]
      if (list.length <= 1) return list.join("")
      return `${list.slice(0, -1).join(", ")} ${this.#word} ${list.at(-1)}`
    }
  }
  Object.defineProperty(Intl, "ListFormat", {
    configurable: true,
    writable: true,
    value: ListFormat,
  })
}
