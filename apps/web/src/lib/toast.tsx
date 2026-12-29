/**
 * The one place the web shows a toast from: screens call `toast(...)`,
 * `toast.success(...)`, `toast.warning(...)` and `toast.error(...)`. Every
 * toast is drawn by `ToastCard` (`toast.custom`), so Sonner keeps the stack,
 * the swipe and the timer while the look is the app's own. The toaster itself
 * is `AppToaster`, mounted by `AppProviders`.
 *
 * Policy: say what happened only when the screen does not already show it (a
 * panel closing over the new event is its own confirmation), and offer an
 * action ("Desfazer") when the person can reasonably take it back.
 */
import { toast as sonner } from "sonner"

import {
  ToastCard,
  type ToastAction,
  type ToastKind,
} from "@/components/toast/toast-card"

const DURATION = 4000
/** An action ("Desfazer") needs a little longer to be reached. */
const ACTION_DURATION = 6000
/** A failure is read slower, and often says what to do next. */
const PROBLEM_DURATION = 8000

type ToastOptions = {
  /** Showing the same id again updates that toast in place. */
  id?: string | number
  description?: string
  /** The one thing the person can do about it. */
  action?: ToastAction
}

/** The time on screen, in ms. */
export function toastDuration(kind: ToastKind, hasAction: boolean) {
  if (kind === "error" || kind === "warning") return PROBLEM_DURATION
  return hasAction ? ACTION_DURATION : DURATION
}

function show(
  kind: ToastKind,
  message: string,
  { id: updates, description, action }: ToastOptions = {}
) {
  const duration = toastDuration(kind, action !== undefined)
  const stamp = Date.now()
  return sonner.custom(
    (id) => (
      <ToastCard
        id={id}
        kind={kind}
        title={message}
        description={description}
        action={action}
        duration={duration}
        stamp={stamp}
      />
    ),
    { duration, ...(updates === undefined ? {} : { id: updates }) }
  )
}

export const toast = Object.assign(
  (message: string, options?: ToastOptions) =>
    show("default", message, options),
  {
    success: (message: string, options?: ToastOptions) =>
      show("success", message, options),
    warning: (message: string, options?: ToastOptions) =>
      show("warning", message, options),
    /** An empty message (a failure handled elsewhere, e.g. a refresh) shows nothing. */
    error: (message: string, options?: ToastOptions) =>
      message === "" ? undefined : show("error", message, options),
    dismiss: (id: string | number) => sonner.dismiss(id),
  }
)
