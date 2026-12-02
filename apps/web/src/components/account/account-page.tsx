import { PageHeader } from "@/components/spaces/page-header"
import { DangerSection } from "@/components/account/danger-section"
import { PasswordSection } from "@/components/account/password-section"
import { ProfileSection } from "@/components/account/profile-section"
import { SessionsSection } from "@/components/account/sessions-section"

/**
 * Profile, password, sessions and the danger zone as one calm column. There
 * is no page-level entrance: the shell already carries the navigation, and
 * the sections hold the motion that means something (dialog steps, sessions
 * collapsing when they end).
 */
export function AccountPage() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-8">
      <PageHeader
        title="Conta"
        description="Seu perfil, segurança e sessões."
      />
      <ProfileSection />
      <PasswordSection />
      <SessionsSection />
      <DangerSection />
    </div>
  )
}
