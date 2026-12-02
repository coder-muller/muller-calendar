import { Outlet, useLocation } from "@tanstack/react-router"

import { SidebarInset, SidebarProvider } from "@workspace/ui/components/sidebar"

import { AppSidebar } from "@/components/shell/app-sidebar"
import { ShellHeader } from "@/components/shell/shell-header"
import { useActiveSpaceId } from "@/lib/spaces/use-active-space-id"
import { useSpaceRecovery } from "@/lib/spaces/use-space-recovery"

/** The sidebar remembers its state in a cookie it writes but never reads. */
function readSidebarOpen() {
  return !document.cookie
    .split("; ")
    .some((cookie) => cookie === "sidebar_state=false")
}

/**
 * The signed-in frame: sidebar, header, content. Navigation does not animate
 * the frame; only the content fades in (150ms, opacity, no slide), once per
 * route change or space switch, by keying it on both. Entries on the page
 * itself (lists, dialogs) are the screens' own business.
 */
export function AppShell() {
  const pathname = useLocation({ select: (location) => location.pathname })
  const spaceId = useActiveSpaceId()
  useSpaceRecovery()

  return (
    <SidebarProvider defaultOpen={readSidebarOpen()}>
      <AppSidebar />
      <SidebarInset className="min-w-0">
        <ShellHeader />
        <div
          key={`${spaceId ?? "none"}:${pathname}`}
          className="flex-1 animate-quiet-fade"
        >
          <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-4 py-6 pb-[max(env(safe-area-inset-bottom),1.5rem)] md:px-8 md:py-10">
            <Outlet />
          </div>
        </div>
      </SidebarInset>
    </SidebarProvider>
  )
}
