import { Outlet } from "@tanstack/react-router"

import { SearchProvider } from "@/components/search/search-provider"
import { AppHeader } from "@/components/shell/app-header"
import { HeaderSlotProvider } from "@/components/shell/header-slot"
import { PasskeyNudge } from "@/components/shell/passkey-nudge"
import { RealtimeProvider } from "@/lib/realtime/realtime-provider"
import { useApplyEventPalette } from "@/lib/spaces/appearance"
import { useActiveSpaceId } from "@/lib/spaces/use-active-space-id"
import { useSpaceRecovery } from "@/lib/spaces/use-space-recovery"

/**
 * The signed-in frame: one header across the top, the page below. The frame
 * never animates; the page fades in once (150ms, opacity only) when the space
 * changes, by keying on it. Settings keep their aside still and fade only
 * their own content (see SettingsLayout).
 */
export function AppShell() {
  const spaceId = useActiveSpaceId()
  useSpaceRecovery()
  useApplyEventPalette()

  return (
    <RealtimeProvider spaceId={spaceId}>
      <SearchProvider>
        <HeaderSlotProvider>
          <div className="flex min-h-svh flex-col bg-background">
            <AppHeader />
            <main
              key={spaceId ?? "none"}
              className="flex min-w-0 flex-1 animate-quiet-fade flex-col"
            >
              <Outlet />
            </main>
            <PasskeyNudge />
          </div>
        </HeaderSlotProvider>
      </SearchProvider>
    </RealtimeProvider>
  )
}
