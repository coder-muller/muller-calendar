import { createFileRoute, redirect } from "@tanstack/react-router"

/**
 * `/app` was the calendar's address; old links and bookmarks keep working by
 * moving on to `/calendar` with the same `view` and `date`. It sits outside
 * the authed layout so a signed-out visitor goes through sign-in with
 * `next=/calendar...` (the guard runs on the destination), not `/app`.
 */
export const Route = createFileRoute("/app")({
  beforeLoad: ({ location }) => {
    const { view, date } = location.search as Record<string, unknown>

    throw redirect({
      to: "/calendar",
      search: {
        ...(view === "day" || view === "week" || view === "month"
          ? { view }
          : {}),
        ...(typeof date === "string" ? { date } : {}),
      },
      replace: true,
      statusCode: 308,
    })
  },
})
