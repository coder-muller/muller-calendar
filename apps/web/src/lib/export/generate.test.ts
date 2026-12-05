import { afterAll, describe, expect, test } from "bun:test"

import { generateExportFile } from "./generate"
import { makeDocument } from "./render/fixtures"

type Listener = (event: unknown) => void

class FakeWorker {
  static all: FakeWorker[] = []
  static onPost: (worker: FakeWorker, message: { id: number }) => void =
    () => {}
  listeners = new Map<string, Listener[]>()
  terminated = false

  constructor() {
    FakeWorker.all.push(this)
  }

  addEventListener(type: string, listener: Listener) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener])
  }

  emit(type: string, event: unknown = { preventDefault() {} }) {
    for (const listener of this.listeners.get(type) ?? []) listener(event)
  }

  postMessage(message: { id?: number; warm?: string }) {
    if (message.id !== undefined) FakeWorker.onPost(this, { id: message.id })
  }

  terminate() {
    this.terminated = true
  }
}

const real = globalThis.Worker
Object.assign(globalThis, { Worker: FakeWorker })
afterAll(() => {
  globalThis.Worker = real
})

const doc = makeDocument({ entries: 1, format: "xlsx" })
const answer = (worker: FakeWorker, id: number) =>
  worker.emit("message", { data: { id, bytes: new Uint8Array([1, 2, 3]) } })

describe("generateExportFile", () => {
  test("a worker that errors after answering is replaced, not abandoned", async () => {
    FakeWorker.all = []
    FakeWorker.onPost = (worker, { id }) => {
      queueMicrotask(() => answer(worker, id))
    }
    const first = await generateExportFile(doc)
    expect(first.size).toBe(3)
    expect(FakeWorker.all).toHaveLength(1)

    // It breaks later, with a request in flight: that request fails...
    FakeWorker.onPost = (worker) => {
      queueMicrotask(() => worker.emit("error"))
    }
    await expect(generateExportFile(doc)).rejects.toThrow()
    expect(FakeWorker.all[0].terminated).toBe(true)

    // ...and the next export uses a fresh worker, not the main thread.
    FakeWorker.onPost = (worker, { id }) => {
      queueMicrotask(() => answer(worker, id))
    }
    expect((await generateExportFile(doc)).size).toBe(3)
    expect(FakeWorker.all).toHaveLength(2)
  })

  test("a worker that fails before answering falls back to the main thread, and abort still rejects", async () => {
    FakeWorker.all = []
    FakeWorker.onPost = (worker) => {
      queueMicrotask(() => worker.emit("error"))
    }
    // The first worker answered in the previous test, so break it by hand
    // until the pool holds one that never answered.
    for (let attempt = 0; attempt < 3; attempt++) {
      // oxlint-disable-next-line no-await-in-loop
      await generateExportFile(doc).catch(() => {})
    }
    const file = await generateExportFile(doc)
    expect(file.size).toBeGreaterThan(0)

    // On the main thread now: an abort rejects without waiting for the render.
    const controller = new AbortController()
    const pending = generateExportFile(doc, { signal: controller.signal })
    controller.abort()
    await expect(pending).rejects.toMatchObject({ name: "AbortError" })
  })
})
