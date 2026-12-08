/* oxlint-disable no-await-in-loop -- a script: each step waits for the last */
/**
 * The choreography of the help demo, free of React: the scene it shows, the
 * clock that paces it (pausable and cancellable, so a closed card leaves no
 * timer behind) and the four beats. One gesture per beat; the lead moves
 * first and the support follows.
 */

export const STEPS = [
  "Modelo com campos",
  "Um campo, dois lugares",
  "Enter continua a lista",
  "Linha vazia fica fora",
] as const

export type Scene = {
  /** The beat the caption and the dots show. */
  step: number
  /** The `{Cliente}` spot in the title and the description. */
  client: "chip" | "field" | "filled"
  typed: string
  typing: boolean
  /** The ring that ties the two places of the same field together. */
  link: boolean
  party: "chip" | "filled"
  vara: "chip" | "field"
  /** The "- João Lima" item the Enter key makes. */
  second: boolean
  /** The empty "Vara:" line has left. */
  gone: boolean
  key: boolean
  /** The whole card is out for the crossfade back to the start. */
  fade: boolean
  /** Changes land without transitions (a jump, a reset). */
  instant: boolean
}

/** The finished state after `level` beats (0 is the untouched template). */
export function sceneAt(level: number): Scene {
  const filled = level >= 1
  return {
    step: level,
    client: filled ? "filled" : "chip",
    typed: filled ? "Souza Lima" : "",
    typing: false,
    link: false,
    party: level >= 2 ? "filled" : "chip",
    vara: level >= 3 ? "field" : "chip",
    second: level >= 2,
    gone: level >= 3,
    key: false,
    fade: false,
    instant: true,
  }
}

const CANCELLED = Symbol("cancelled")

/** Timers that can be paused (hover, focus) and dropped for good. */
export class Clock {
  private dead = false
  private paused = false
  private timer: ReturnType<typeof setTimeout> | undefined
  private left = 0
  private startedAt = 0
  private waiting: { ok: () => void; no: (reason: symbol) => void } | null =
    null

  sleep(ms: number) {
    return new Promise<void>((ok, no) => {
      if (this.dead) {
        no(CANCELLED)
        return
      }
      this.left = ms
      this.waiting = { ok, no }
      if (!this.paused) this.arm()
    })
  }

  private arm() {
    this.startedAt = performance.now()
    this.timer = setTimeout(() => {
      this.timer = undefined
      const waiting = this.waiting
      this.waiting = null
      waiting?.ok()
    }, this.left)
  }

  pause() {
    if (this.paused || this.dead) return
    this.paused = true
    if (this.timer !== undefined) {
      clearTimeout(this.timer)
      this.timer = undefined
      this.left = Math.max(0, this.left - (performance.now() - this.startedAt))
    }
  }

  resume() {
    if (!this.paused || this.dead) return
    this.paused = false
    if (this.waiting) this.arm()
  }

  stop() {
    this.dead = true
    clearTimeout(this.timer)
    this.timer = undefined
    const waiting = this.waiting
    this.waiting = null
    waiting?.no(CANCELLED)
  }
}

type Patch = (change: Partial<Scene>) => void

async function typeName(clock: Clock, patch: Patch) {
  patch({
    step: 1,
    instant: false,
    client: "field",
    typed: "",
    typing: true,
    link: true,
  })
  await clock.sleep(180)
  let typed = ""
  for (const letter of "Souza Lima") {
    typed += letter
    patch({ typed })
    // A little jitter: a person typing, not a metronome.
    await clock.sleep(36 + Math.random() * 20)
  }
  await clock.sleep(100)
  patch({ client: "filled", typing: false })
  await clock.sleep(260)
  patch({ link: false })
}

async function continueList(clock: Clock, patch: Patch) {
  patch({ step: 2, instant: false, party: "filled" })
  await clock.sleep(300)
  patch({ key: true })
  await clock.sleep(260)
  patch({ second: true })
  await clock.sleep(200)
  patch({ key: false })
}

async function dropEmptyLine(clock: Clock, patch: Patch) {
  patch({ step: 3, instant: false, vara: "field" })
  await clock.sleep(380)
  patch({ gone: true })
  await clock.sleep(340)
}

const BEATS = [null, typeName, continueList, dropEmptyLine] as const

/**
 * Plays from beat `from` until the clock stops. The state before a beat is
 * set at once; `delay` is the wait before anything moves.
 */
export async function play(
  clock: Clock,
  set: (scene: Scene) => void,
  patch: Patch,
  from: number,
  delay: number
) {
  try {
    set({ ...sceneAt(Math.max(from - 1, 0)), step: from })
    await clock.sleep(delay || 40)
    patch({ instant: false })
    let index = from
    let wrapped = false
    for (;;) {
      const beat = BEATS[index]
      if (!beat) {
        if (wrapped) {
          // Back to the start: out, reset out of sight, back in.
          patch({ fade: true, instant: false })
          await clock.sleep(170)
          set({ ...sceneAt(0), fade: true })
          await clock.sleep(40)
          patch({ fade: false, instant: false })
          await clock.sleep(200)
        }
        await clock.sleep(1200)
      } else {
        await beat(clock, patch)
        await clock.sleep(index === 3 ? 1600 : 1200)
      }
      index = (index + 1) % BEATS.length
      wrapped = true
    }
  } catch (error) {
    if (error !== CANCELLED) throw error
  }
}
