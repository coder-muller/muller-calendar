import { expect, test } from "bun:test"

import { toast, toastDuration } from "./toast"

// Bug: a failure with "Tentar de novo" leaving as early as a plain "Desfazer".
test("an action never shortens the time of a failure", () => {
  expect(toastDuration("error", true)).toBe(toastDuration("error", false))
  expect(toastDuration("error", true)).toBeGreaterThan(
    toastDuration("default", true)
  )
})

// Bug: a blank card when `apiErrorMessage` returns "" (handled by a refresh).
test("an empty error shows nothing", () => {
  expect(toast.error("")).toBeUndefined()
})
