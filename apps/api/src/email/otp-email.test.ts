import { describe, expect, test } from "bun:test"

import { otpEmailHtml, otpEmailSubject, otpEmailText } from "./otp-email"

describe("otp email", () => {
  test("uses a pt-BR subject per type", () => {
    expect(otpEmailSubject("email-verification")).toBe(
      "Seu código de verificação"
    )
    expect(otpEmailSubject("sign-in")).toBe("Seu código para entrar")
    expect(otpEmailSubject("forget-password")).toBe("Redefina sua senha")
    expect(otpEmailSubject("change-email")).toBe("Confirme seu novo e-mail")
  })

  test("includes the code in both versions", () => {
    expect(otpEmailHtml({ otp: "123456", type: "sign-in" })).toContain("123456")
    expect(otpEmailText({ otp: "123456", type: "sign-in" })).toContain("123456")
  })

  test("escapes the code in HTML", () => {
    const html = otpEmailHtml({
      otp: "<script>x</script>",
      type: "sign-in",
    })
    expect(html).not.toContain("<script>")
    expect(html).toContain("&lt;script&gt;")
  })
})
