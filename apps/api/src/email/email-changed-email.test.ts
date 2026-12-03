import { describe, expect, test } from "bun:test"

import {
  EMAIL_CHANGED_SUBJECT,
  emailChangedHtml,
  emailChangedText,
} from "./email-changed-email"

describe("email changed notice", () => {
  test("has the pt-BR subject", () => {
    expect(EMAIL_CHANGED_SUBJECT).toBe("Seu e-mail foi alterado")
  })

  test("names the new address in both versions", () => {
    for (const body of [
      emailChangedHtml({ newEmail: "novo@example.com" }),
      emailChangedText({ newEmail: "novo@example.com" }),
    ]) {
      expect(body).toContain("novo@example.com")
      expect(body).toContain("Se não foi você")
    }
  })

  test("escapes the address in the HTML", () => {
    const html = emailChangedHtml({ newEmail: 'a"<b>@example.com' })
    expect(html).not.toContain("<b>")
    expect(html).toContain("&lt;b&gt;")
  })
})
