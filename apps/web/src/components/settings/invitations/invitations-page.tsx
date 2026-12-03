import { InvitationsList } from "@/components/settings/invitations/invitations-list"
import { PageContainer } from "@/components/spaces/page-container"
import { PageHeader } from "@/components/spaces/page-header"

/** Invitations sent to you, from any space; each one expires in 7 days. */
export function InvitationsPage() {
  return (
    <PageContainer>
      <PageHeader
        title="Convites"
        description="Convites para entrar em um espaço. Eles expiram em 7 dias."
      />
      <InvitationsList />
    </PageContainer>
  )
}
