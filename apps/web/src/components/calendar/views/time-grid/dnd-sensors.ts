import {
  PointerSensor,
  TouchSensor,
  type PointerSensorOptions,
} from "@dnd-kit/core"
import type { PointerEvent as ReactPointerEvent } from "react"

/**
 * The pointer sensor for mouse and pen only. A finger is the touch sensor's
 * (it waits for a long press, so scrolling stays the browser's); letting the
 * pointer sensor see touches would start a drag after 4px of scroll.
 */
export class MousePenSensor extends PointerSensor {
  static override activators = [
    {
      eventName: "onPointerDown" as const,
      handler: (
        { nativeEvent: event }: ReactPointerEvent,
        options: PointerSensorOptions
      ) => {
        if (
          event.pointerType === "touch" ||
          !event.isPrimary ||
          event.button !== 0
        ) {
          return false
        }
        options.onActivation?.({ event })
        return true
      },
    },
  ]
}

function noop() {}

/**
 * dnd-kit's `TouchSensor.setup()` adds a non-passive `touchmove` listener on
 * `window` for the whole life of the `DndContext`, only so that iOS Safari
 * honours `preventDefault()` in handlers added later. A non-passive listener
 * on the window makes every scroll on the page wait for the main thread, which
 * hurts scrolling on phones for as long as the calendar is mounted.
 *
 * This subclass skips that static setup. The same no-op listener is added
 * when a touch lands on a draggable (the sensor is created on touchstart, and
 * already adds its own non-passive `touchmove` on the touch target at that
 * moment) and removed as soon as that touch ends or is cancelled, which is
 * also when the drag ends. Scrolling elsewhere is untouched.
 */
export class LongPressTouchSensor extends TouchSensor {
  static override setup() {
    return noop
  }

  constructor(props: ConstructorParameters<typeof TouchSensor>[0]) {
    super(props)
    const release = () => {
      window.removeEventListener("touchmove", noop)
      window.removeEventListener("touchend", release)
      window.removeEventListener("touchcancel", release)
    }
    window.addEventListener("touchmove", noop, {
      capture: false,
      passive: false,
    })
    window.addEventListener("touchend", release)
    window.addEventListener("touchcancel", release)
  }
}
