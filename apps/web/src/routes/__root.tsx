import { createRootRouteWithContext, Outlet } from "@tanstack/react-router"

import { NotFound } from "@/components/not-found"
import { RouteError } from "@/components/route-error"
import type { getSession } from "@/lib/auth/session"

export const Route = createRootRouteWithContext<{
  /** One shared, cached session lookup, for guards and links alike. */
  getSession: typeof getSession
}>()({
  component: Outlet,
  notFoundComponent: NotFound,
  errorComponent: RouteError,
})
