import { describe, expect, test } from "bun:test"

import { describeLink, primaryMeetingLink, shortLinkText } from "./links"

describe("describeLink", () => {
  test("recognizes video-call hosts", () => {
    expect(describeLink("https://meet.google.com/abc-defg-hij").kind).toBe(
      "meet"
    )
    expect(describeLink("https://us02web.zoom.us/j/123").kind).toBe("zoom")
    expect(describeLink("https://zoom.us/j/123").label).toBe("Zoom")
    expect(
      describeLink("https://teams.microsoft.com/l/meetup-join/x").label
    ).toBe("Microsoft Teams")
    expect(describeLink("https://acme.webex.com/meet/x").kind).toBe("webex")
  })

  test("never matches on the rest of the URL", () => {
    expect(describeLink("https://evil.com/meet.google.com").kind).toBe("link")
    expect(describeLink("https://notzoom.us/j/1").kind).toBe("link")
    expect(describeLink("https://zoom.us.evil.com/j/1").kind).toBe("link")
    expect(describeLink("https://evil.com/?u=teams.microsoft.com").kind).toBe(
      "link"
    )
  })

  test("other links show the host without www", () => {
    expect(describeLink("https://www.notion.so/page")).toEqual({
      kind: "link",
      label: "notion.so",
      host: "notion.so",
    })
  })
})

describe("primaryMeetingLink", () => {
  test("is the first video-call link", () => {
    expect(
      primaryMeetingLink([
        "https://notion.so/x",
        "https://zoom.us/j/1",
        "https://meet.google.com/a",
      ])
    ).toBe("https://zoom.us/j/1")
  })

  test("is undefined without one", () => {
    expect(primaryMeetingLink(["https://notion.so/x"])).toBeUndefined()
    expect(primaryMeetingLink([])).toBeUndefined()
  })
})

describe("shortLinkText", () => {
  test("eproc hearings show the host and the case number", () => {
    expect(
      shortLinkText(
        "https://eproc1g.tjrs.jus.br/eproc/externo_controlador.php?acao=webex_externo/acessar_webconferencia_qrcode&numProcesso=50010197920268210067&idMinuta=11789399740693839754028178560&hash=4a811dc754df"
      )
    ).toBe("eproc1g.tjrs.jus.br · Proc. 50010197920268210067")
  })

  test("video calls show the host and the meeting code", () => {
    expect(shortLinkText("https://us02web.zoom.us/j/81234567890?pwd=abc")).toBe(
      "us02web.zoom.us · 812 3456 7890"
    )
    expect(
      shortLinkText("https://meet.google.com/abc-defg-hij?authuser=0")
    ).toBe("meet.google.com · abc-defg-hij")
    expect(
      shortLinkText("https://teams.microsoft.com/meet/123456789012?p=x")
    ).toBe("teams.microsoft.com · 123 456 789 012")
    expect(shortLinkText("https://acme.webex.com/meet/joao.silva")).toBe(
      "acme.webex.com · joao.silva"
    )
  })

  test("anything without a code is the whole URL", () => {
    const urls = [
      "https://www.notion.so/page",
      "https://teams.microsoft.com/l/meetup-join/19%3ameeting_abc",
      "https://zoom.us/my/someone",
      "https://meet.google.com/landing",
      "https://exemplo.com/?numProcesso=<script>",
      "not a url",
    ]
    for (const url of urls) expect(shortLinkText(url)).toBe(url)
  })
})

describe("non-http links", () => {
  test("are never a meeting link", () => {
    const evil = "javascript://meet.google.com/%0Aalert(1)"
    expect(describeLink(evil).kind).toBe("link")
    expect(primaryMeetingLink([evil])).toBeUndefined()
  })
})
