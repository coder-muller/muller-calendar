import { PointerSensor, type PointerSensorOptions } from "@dnd-kit/core"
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
