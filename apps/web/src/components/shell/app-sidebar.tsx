import { Link, useLocation } from "@tanstack/react-router"

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSkeleton,
  SidebarRail,
  useSidebar,
} from "@workspace/ui/components/sidebar"

import { NAV_ITEMS } from "@/components/shell/nav"
import { SpaceSwitcher } from "@/components/shell/space-switcher"
import { UserMenu } from "@/components/shell/user-menu"
import { useCurrentSpace } from "@/lib/spaces/queries"

/**
 * White sidebar with a hairline border. Collapses to icons on desktop and is
 * a sheet on phones. Entries the person has no permission for are left out;
 * until their permissions load, those slots show a skeleton so the list does
 * not jump.
 */
export function AppSidebar() {
  const pathname = useLocation({ select: (location) => location.pathname })
  const { setOpenMobile } = useSidebar()
  const { data } = useCurrentSpace()
  const me = data?.me

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SpaceSwitcher />
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {NAV_ITEMS.map((item) => {
                if (me && !item.visible(me)) return null

                // Everyone sees the rest; this slot waits for my permissions.
                if (!me && item.gated) {
                  return (
                    <SidebarMenuItem key={item.to}>
                      <SidebarMenuSkeleton showIcon />
                    </SidebarMenuItem>
                  )
                }

                const active = pathname === item.to
                const Icon = item.icon

                return (
                  <SidebarMenuItem key={item.to}>
                    <SidebarMenuButton
                      isActive={active}
                      tooltip={item.label}
                      className="max-md:h-11"
                      render={
                        <Link
                          to={item.to}
                          aria-current={active ? "page" : undefined}
                          onClick={() => setOpenMobile(false)}
                        />
                      }
                    >
                      <Icon aria-hidden />
                      <span>{item.label}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                )
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <UserMenu />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
