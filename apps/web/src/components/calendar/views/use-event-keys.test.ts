import { describe, expect, it } from "bun:test"

import { eventKeyAction } from "./use-event-keys"

function press(name: string, extra: Record<string, unknown> = {}) {
  return {
    key: name,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    repeat: false,
    nativeEvent: { isComposing: false },
    ...extra,
  }
}

describe("eventKeyAction", () => {
  it("opens the editor on E, either case", () => {
    expect(eventKeyAction(press("e"), false)).toBe("edit")
    expect(eventKeyAction(press("E"), false)).toBe("edit")
  })

  it("deletes only when the event can be deleted", () => {
    expect(eventKeyAction(press("Delete"), true)).toBe("delete")
    expect(eventKeyAction(press("Backspace"), true)).toBe("delete")
    expect(eventKeyAction(press("Delete"), false)).toBeNull()
  })

  it("ignores modifiers, repeats and composition", () => {
    expect(eventKeyAction(press("e", { metaKey: true }), true)).toBeNull()
    expect(eventKeyAction(press("e", { shiftKey: true }), true)).toBeNull()
    expect(eventKeyAction(press("e", { repeat: true }), true)).toBeNull()
    expect(
      eventKeyAction(press("e", { nativeEvent: { isComposing: true } }), true)
    ).toBeNull()
  })

  it("leaves other keys alone", () => {
    expect(eventKeyAction(press("Enter"), true)).toBeNull()
    expect(eventKeyAction(press(" "), true)).toBeNull()
  })
})
