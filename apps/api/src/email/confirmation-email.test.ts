import { describe, expect, test } from "bun:test"

import {
  confirmationEmailHtml,
  confirmationEmailSubject,
  confirmationEmailText,
} from "./confirmation-email"

describe("confirmation email", () => {
  test("has a pt-BR subject per action", () => {
    expect(confirmationEmailSubject("delete-account")).toBe(
      "Seu código para excluir a conta"
    )
    expect(confirmationEmailSubject("delete-space")).toBe(
      "Seu código para excluir o espaço"
    )
    expect(confirmationEmailSubject("transfer-ownership")).toBe(
      "Seu código para transferir o espaço"
    )
    expect(confirmationEmailSubject("add-passkey")).toBe(
      "Seu código para adicionar um passkey"
    )
  })

  test("includes the code and the expiry in both versions", () => {
    const args = { code: "123456", action: "delete-space" } as const
    for (const body of [
      confirmationEmailHtml(args),
      confirmationEmailText(args),
    ]) {
      expect(body).toContain("123456")
      expect(body).toContain("10 minutos")
    }
  })

  test("escapes the code in HTML", () => {
    const html = confirmationEmailHtml({
      code: "<script>x</script>",
      action: "delete-account",
    })
    expect(html).not.toContain("<script>")
    expect(html).toContain("&lt;script&gt;")
  })
})
