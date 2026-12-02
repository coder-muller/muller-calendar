import { useState } from "react"
import { Link } from "@tanstack/react-router"
import {
  IconDeviceDesktop,
  IconLogout,
  IconMail,
  IconMoon,
  IconSelector,
  IconSun,
  IconUser,
} from "@tabler/icons-react"
import { toast } from "@/lib/toast"

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu"
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@workspace/ui/components/sidebar"

import { InvitationsInbox } from "@/components/shell/invitations-inbox"
import { MemberAvatar } from "@/components/spaces/member-avatar"
import { useTheme } from "@/components/theme-provider"
import { useSignOut } from "@/lib/account/mutations"
import { apiErrorMessage } from "@/lib/api"
import { useSessionUser } from "@/lib/auth/use-session-user"
import { useMyInvitations } from "@/lib/spaces/queries"

type Theme = "light" | "dark" | "system"

function isTheme(value: string): value is Theme {
  return value === "light" || value === "dark" || value === "system"
}

/**
 * The bottom of the sidebar: who I am, and everything personal: my account,
 * the invitations sent to me (with a count), the theme and signing out.
 */
export function UserMenu() {
  const user = useSessionUser()
  const { isMobile, setOpenMobile } = useSidebar()
  const { theme, setTheme } = useTheme()
  const invitations = useMyInvitations()
  const signOut = useSignOut()
  const [inboxOpen, setInboxOpen] = useState(false)
  const pending = invitations.data?.length ?? 0

  if (!user) return null

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <SidebarMenuButton
                size="lg"
                tooltip={user.name}
                className="max-md:h-14"
              />
            }
          >
            <span className="relative">
              <MemberAvatar name={user.name} image={user.image} />
              {pending > 0 ? (
                <span
                  aria-hidden
                  className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-primary ring-2 ring-sidebar"
                />
              ) : null}
            </span>
            <span className="grid min-w-0 flex-1 text-left leading-tight">
              <span className="truncate font-medium">{user.name}</span>
              <span className="truncate text-xs text-muted-foreground">
                {user.email}
              </span>
            </span>
            {pending > 0 ? (
              <span className="sr-only">
                {pending === 1
                  ? "1 convite pendente"
                  : `${pending} convites pendentes`}
              </span>
            ) : null}
            <IconSelector
              aria-hidden
              className="ml-auto text-muted-foreground"
            />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            side={isMobile ? "top" : "right"}
            align="end"
            sideOffset={8}
            className="w-64 max-w-[calc(100vw-1.5rem)]"
          >
            <DropdownMenuGroup>
              <DropdownMenuLabel className="flex items-center gap-2 py-2">
                <MemberAvatar name={user.name} image={user.image} />
                <span className="grid min-w-0 flex-1 leading-tight">
                  <span className="truncate text-sm font-medium text-foreground">
                    {user.name}
                  </span>
                  <span className="truncate text-xs font-normal text-muted-foreground">
                    {user.email}
                  </span>
                </span>
              </DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem
                className="max-md:min-h-11"
                render={
                  <Link to="/account" onClick={() => setOpenMobile(false)} />
                }
              >
                <IconUser aria-hidden />
                Conta
              </DropdownMenuItem>
              <DropdownMenuItem
                className="max-md:min-h-11"
                onClick={() => setInboxOpen(true)}
              >
                <IconMail aria-hidden />
                Convites
                {pending > 0 ? (
                  <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-medium text-primary-foreground tabular-nums">
                    {pending}
                    <span className="sr-only">
                      {pending === 1 ? " pendente" : " pendentes"}
                    </span>
                  </span>
                ) : null}
              </DropdownMenuItem>
              <DropdownMenuSub>
                <DropdownMenuSubTrigger className="max-md:min-h-11">
                  <IconSun aria-hidden />
                  Tema
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                  <DropdownMenuRadioGroup
                    value={theme}
                    onValueChange={(value) => {
                      if (isTheme(value)) setTheme(value)
                    }}
                  >
                    <DropdownMenuRadioItem
                      value="light"
                      className="max-md:min-h-11"
                    >
                      <IconSun aria-hidden />
                      Claro
                    </DropdownMenuRadioItem>
                    <DropdownMenuRadioItem
                      value="dark"
                      className="max-md:min-h-11"
                    >
                      <IconMoon aria-hidden />
                      Escuro
                    </DropdownMenuRadioItem>
                    <DropdownMenuRadioItem
                      value="system"
                      className="max-md:min-h-11"
                    >
                      <IconDeviceDesktop aria-hidden />
                      Sistema
                    </DropdownMenuRadioItem>
                  </DropdownMenuRadioGroup>
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="max-md:min-h-11"
              disabled={signOut.isPending}
              onClick={() =>
                signOut.mutate(undefined, {
                  onError: (error) =>
                    toast.error(
                      apiErrorMessage(
                        error,
                        "Não foi possível sair. Tente novamente."
                      )
                    ),
                })
              }
            >
              <IconLogout aria-hidden />
              Sair
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
      <InvitationsInbox open={inboxOpen} onOpenChange={setInboxOpen} />
    </SidebarMenu>
  )
}
