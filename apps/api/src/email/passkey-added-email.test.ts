import { describe, expect, test } from "bun:test"

import {
  formatPasskeyAddedAt,
  PASSKEY_ADDED_SUBJECT,
  passkeyAddedHtml,
  passkeyAddedText,
} from "./passkey-added-email"

const addedAt = new Date("2026-12-02T15:30:00Z")

describe("passkey added notice", () => {
  test("has the pt-BR subject", () => {
    expect(PASSKEY_ADDED_SUBJECT).toBe("Um passkey foi adicionado à sua conta")
  })

  test("names the passkey, the date and what to do, in both versions", () => {
    for (const body of [
      passkeyAddedHtml({ name: "MacBook", addedAt }),
      passkeyAddedText({ name: "MacBook", addedAt }),
    ]) {
      expect(body).toContain("MacBook")
      expect(body).toContain("2 de dezembro de 2026")
      expect(body).toContain("remova o passkey em Conta")
      expect(body).toContain("troque sua senha")
    }
  })

  test("keeps control characters out of the plain-text name", () => {
    const text = passkeyAddedText({ name: "Mac\r\nBcc: x@y.z", addedAt })
    expect(text).toContain("Nome: Mac  Bcc: x@y.z\n")
    expect(text).not.toContain("\r")
  })

  test("formats the date in Brasília time", () => {
    expect(formatPasskeyAddedAt(addedAt)).toContain("12:30")
  })

  test("escapes the passkey name in the HTML", () => {
    const html = passkeyAddedHtml({ name: '<img src="x">', addedAt })
    expect(html).not.toContain("<img")
    expect(html).toContain("&lt;img")
  })
})
