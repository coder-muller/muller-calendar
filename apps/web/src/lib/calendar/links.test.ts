import { describe, expect, test } from "bun:test"

import { describeLink, primaryMeetingLink } from "./links"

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
