import { describe, expect, test } from "bun:test"
import { createElement, Suspense, type ComponentType } from "react"
import { renderToString } from "react-dom/server"

import { markFirstScreenReady } from "@/lib/idle"
import { lazyComponent } from "@/lib/lazy-component"

type Props = { open?: boolean }
const Hello: ComponentType<Props> = () => createElement("p", null, "hello")

const html = (part: { Component: ComponentType<Props> }, props: Props = {}) =>
  renderToString(
    createElement(
      Suspense,
      { fallback: null },
      createElement(part.Component, props)
    )
  ).replaceAll(/<!--.*?-->/g, "")

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

// The "first screen ready" flag is module state that cannot be reset: the
// tests that need it unset come first.
describe("lazyComponent before the first screen is ready", () => {
  test("renders nothing until it is asked for", async () => {
    const part = lazyComponent(() => Promise.resolve(Hello))
    expect(html(part)).toBe("")
  })

  test("preload() on intent makes it wanted, and it renders once loaded", async () => {
    const part = lazyComponent(() => Promise.resolve(Hello))
    const seen: number[] = []
    const stop = part.store.subscribe(() => seen.push(part.store.getSnapshot()))

    part.preload()
    // Wanted at once (a re-render), then again when the code arrives.
    expect(seen.length).toBe(1)
    await flush()
    expect(seen.length).toBe(2)
    expect(new Set(seen).size).toBe(2)
    expect(html(part)).toContain("hello")

    stop()
    part.preload()
    expect(seen.length).toBe(2)
  })

  test("an unloaded instance does not render on first-screen readiness alone until it fires", async () => {
    const part = lazyComponent(() => Promise.resolve(Hello))
    const before = part.store.getSnapshot()
    let calls = 0
    const stop = part.store.subscribe(() => (calls += 1))
    markFirstScreenReady()
    expect(calls).toBe(1)
    expect(part.store.getSnapshot()).not.toBe(before)
    stop()
  })
})

describe("lazyComponent", () => {
  test("renders a preloaded component synchronously, without Suspense", async () => {
    const part = lazyComponent(() => Promise.resolve(Hello))
    part.preload()
    await flush()
    expect(renderToString(createElement(part.Component, {}))).toContain("hello")
  })

  test("a rejected load is tried again by the next preload()", async () => {
    let attempts = 0
    const part = lazyComponent<Props>(() => {
      attempts += 1
      return attempts === 1
        ? Promise.reject(new Error("chunk 404"))
        : Promise.resolve(Hello)
    })
    part.preload()
    await flush()
    expect(attempts).toBe(1)

    let calls = 0
    const stop = part.store.subscribe(() => (calls += 1))
    part.preload()
    // Asked again: instances re-render to retry.
    expect(calls).toBeGreaterThan(0)
    await flush()
    expect(attempts).toBe(2)
    expect(html(part)).toContain("hello")
    stop()
  })

  test("a rejection does not stick to later renders of an open instance", async () => {
    let attempts = 0
    const part = lazyComponent<Props>(() => {
      attempts += 1
      return attempts === 1
        ? Promise.reject(new Error("offline"))
        : Promise.resolve(Hello)
    })
    // The first render starts the failing load through `lazy`.
    html(part, { open: true })
    await flush()
    expect(attempts).toBe(1)
    // A later render uses a fresh `lazy`, which loads again.
    html(part, { open: true })
    await flush()
    expect(attempts).toBe(2)
    expect(html(part, { open: true })).toContain("hello")
  })
})

describe("lazyComponent load() and isLoaded()", () => {
  test("load() resolves once the code is in memory", async () => {
    const part = lazyComponent(() => Promise.resolve(Hello))
    expect(part.isLoaded()).toBe(false)
    await part.load()
    expect(part.isLoaded()).toBe(true)
  })

  test("load() rejects when the code cannot load, and a later load() retries", async () => {
    let attempts = 0
    const part = lazyComponent<Props>(() => {
      attempts += 1
      return attempts === 1
        ? Promise.reject(new Error("chunk 404"))
        : Promise.resolve(Hello)
    })
    let failed = false
    await part.load().catch(() => (failed = true))
    expect(failed).toBe(true)
    expect(part.isLoaded()).toBe(false)
    await part.load()
    expect(part.isLoaded()).toBe(true)
  })
})

type SurfaceProps = { open: boolean }
const Surface: ComponentType<SurfaceProps> = ({ open }) =>
  createElement("p", null, open ? "open" : "closed")

const surface = () =>
  lazyComponent<SurfaceProps>(() => Promise.resolve(Surface), {
    deferOpen: {
      isOpen: (props) => props.open,
      closed: (props) => ({ ...props, open: false }),
    },
  })

const render = (part: ReturnType<typeof surface>, open: boolean) =>
  renderToString(createElement(part.Component, { open })).replaceAll(
    /<!--.*?-->/g,
    ""
  )

describe("lazyComponent with deferOpen", () => {
  test("asked open before the code is here, it draws nothing (never mounts open)", () => {
    const part = surface()
    expect(render(part, true)).toBe("")
  })

  test("asked open the render the code is here, it mounts closed first", async () => {
    const part = surface()
    await part.load()
    expect(render(part, true)).toContain("closed")
  })

  test("mounted closed once loaded, without waiting to be opened", async () => {
    const part = surface()
    await part.load()
    expect(render(part, false)).toContain("closed")
  })
})
