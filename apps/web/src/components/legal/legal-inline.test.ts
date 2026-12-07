import { describe, expect, test } from "bun:test"

import {
  classifyHref,
  formatLegalDate,
  isCodeCell,
  parseInline,
  validateLegalSearch,
} from "./legal-text"

describe("parseInline", () => {
  test("plain text is one node", () => {
    expect(parseInline("Olá, mundo.")).toEqual([
      { type: "text", text: "Olá, mundo." },
    ])
  })

  test("bold, text and links keep their order", () => {
    expect(
      parseInline("Veja **isto** e a [Política](/privacy#exclusao), ok.")
    ).toEqual([
      { type: "text", text: "Veja " },
      { type: "bold", children: [{ type: "text", text: "isto" }] },
      { type: "text", text: " e a " },
      { type: "link", label: "Política", href: "/privacy#exclusao" },
      { type: "text", text: ", ok." },
    ])
  })

  test("a link at the very start or end leaves no empty text", () => {
    expect(parseInline("[a](#x)")).toEqual([
      { type: "link", label: "a", href: "#x" },
    ])
  })

  test("unmatched markers stay as text", () => {
    expect(parseInline("2 ** 3 e [sem link]")).toEqual([
      { type: "text", text: "2 ** 3 e [sem link]" },
    ])
  })

  test("glossary terms: key defaults to the lowercased label", () => {
    expect(parseInline("o [[LGPD]] e as [[passkeys|passkey]]")).toEqual([
      { type: "text", text: "o " },
      { type: "term", label: "LGPD", key: "lgpd" },
      { type: "text", text: " e as " },
      { type: "term", label: "passkeys", key: "passkey" },
    ])
  })

  test("a term inside bold stays a term", () => {
    expect(parseInline("é o **[[controlador]]** dos dados")).toEqual([
      { type: "text", text: "é o " },
      {
        type: "bold",
        children: [{ type: "term", label: "controlador", key: "controlador" }],
      },
      { type: "text", text: " dos dados" },
    ])
  })

  test("a term before a parenthesis is not a link", () => {
    expect(
      parseInline("[[Execução de contrato|execucao-de-contrato]] (art. 7º)")
    ).toEqual([
      {
        type: "term",
        label: "Execução de contrato",
        key: "execucao-de-contrato",
      },
      { type: "text", text: " (art. 7º)" },
    ])
  })

  test("mailto links keep the whole address", () => {
    expect(parseInline("[a@b.co](mailto:a@b.co)")).toEqual([
      { type: "link", label: "a@b.co", href: "mailto:a@b.co" },
    ])
  })
})

describe("classifyHref", () => {
  test("routes, with and without a hash", () => {
    expect(classifyHref("/privacy")).toEqual({ kind: "route", to: "/privacy" })
    expect(classifyHref("/privacy#exclusao")).toEqual({
      kind: "route",
      to: "/privacy",
      hash: "exclusao",
    })
  })

  test("same-page anchors, mail and external links", () => {
    expect(classifyHref("#cookies")).toEqual({ kind: "anchor", id: "cookies" })
    expect(classifyHref("mailto:a@b.co")).toEqual({
      kind: "mailto",
      href: "mailto:a@b.co",
    })
    expect(classifyHref("https://example.com")).toEqual({
      kind: "external",
      href: "https://example.com",
    })
  })
})

describe("formatLegalDate", () => {
  test("writes the long pt-BR date, whatever the local zone", () => {
    expect(formatLegalDate("2026-12-07")).toBe("7 de dezembro de 2026")
    expect(formatLegalDate("2027-01-01")).toBe("1 de janeiro de 2027")
  })
})

describe("isCodeCell", () => {
  test("cookie names are code, prose and short words are not", () => {
    expect(isCodeCell("__Secure-better-auth.session_token")).toBe(true)
    expect(isCodeCell("sidebar_state")).toBe(true)
    expect(isCodeCell("better-auth-passkey")).toBe(true)
    expect(isCodeCell("7 dias")).toBe(false)
    expect(isCodeCell("Resend")).toBe(false)
    expect(isCodeCell("e-mail")).toBe(false)
  })
})

describe("validateLegalSearch", () => {
  test("keeps only ver=resumo", () => {
    expect(validateLegalSearch({ ver: "resumo" })).toEqual({ ver: "resumo" })
    expect(validateLegalSearch({ ver: "completo" })).toEqual({})
    expect(validateLegalSearch({ ver: 1, x: "y" })).toEqual({})
  })
})
