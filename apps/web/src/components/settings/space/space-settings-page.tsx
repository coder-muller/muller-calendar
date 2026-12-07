import { useCallback, useState } from "react"
import { LazyMotion, domMax } from "motion/react"

import { Button } from "@workspace/ui/components/button"
import { Skeleton } from "@workspace/ui/components/skeleton"

import {
  DangerZone,
  LeaveSection,
} from "@/components/settings/space/danger-sections"
import {
  AppearanceSection,
  AppearanceSkeleton,
} from "@/components/settings/space/appearance-section"
import { GeneralSection } from "@/components/settings/space/general-section"
import {
  HolidaysSection,
  HolidaysSkeleton,
} from "@/components/settings/space/holidays-section"
import { TransferFlow } from "@/components/settings/space/transfer-dialog"
import { TransferSection } from "@/components/settings/space/transfer-section"
import { PageContainer } from "@/components/spaces/page-container"
import { PageHeader } from "@/components/spaces/page-header"
import { useCurrentSpace, useSpaceMembers } from "@/lib/spaces/queries"

function SpaceSettingsSkeleton() {
  return (
    <div className="grid gap-6" aria-busy="true" aria-label="Carregando">
      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="grid gap-2 p-4 sm:p-6">
          <Skeleton className="h-5 w-20" />
          <Skeleton className="h-4 w-64 max-w-full" />
        </div>
        <div className="flex gap-6 px-4 pb-6 sm:px-6">
          <Skeleton className="size-14 shrink-0 rounded-xl" />
          <div className="grid flex-1 gap-4">
            <Skeleton className="h-11 w-full rounded-lg" />
            <Skeleton className="h-11 w-full rounded-lg" />
          </div>
        </div>
        <div className="h-[57px] border-t bg-muted/40" />
      </div>
      <AppearanceSkeleton />
      <HolidaysSkeleton />
    </div>
  )
}

export function SpaceSettingsPage() {
  const query = useCurrentSpace()
  const current = query.data
  const membersQuery = useSpaceMembers()
  const [transferOpen, setTransferOpen] = useState(false)
  const [transferTo, setTransferTo] = useState<string | null>(null)
  const startTransfer = useCallback((memberId: string | null) => {
    setTransferTo(memberId)
    setTransferOpen(true)
  }, [])
  const candidates = (membersQuery.data?.members ?? []).filter(
    (member) => !member.isOwner && !member.isMe
  )
  const canEdit =
    current !== undefined &&
    (current.me.isOwner ||
      (current.me.permissions.organization?.includes("update") ?? false))

  return (
    <LazyMotion features={domMax} strict>
      <PageContainer>
        <PageHeader
          title="Geral"
          description={
            current
              ? `Como o ${current.space.name} aparece para quem faz parte dele.`
              : undefined
          }
        />

        {current ? (
          <div className="grid gap-10">
            <GeneralSection
              space={current.space}
              canEdit={canEdit}
              isOwner={current.me.isOwner}
            />
            <div id="aparencia" className="scroll-mt-24">
              <AppearanceSection
                palette={current.space.eventPalette}
                canEdit={canEdit}
              />
            </div>
            <div id="feriados" className="scroll-mt-24">
              <HolidaysSection canEdit={canEdit} />
            </div>
            {current.me.isOwner ? (
              <>
                <div id="transfer" className="scroll-mt-24">
                  <TransferSection
                    ownerLabel={current.space.ownerLabel}
                    onStart={startTransfer}
                  />
                </div>
                <div id="excluir-espaco" className="scroll-mt-24">
                  <DangerZone spaceName={current.space.name} />
                </div>
              </>
            ) : (
              <div id="sair-do-espaco" className="scroll-mt-24">
                <LeaveSection spaceName={current.space.name} />
              </div>
            )}
          </div>
        ) : query.isError ? (
          <div
            role="alert"
            className="flex flex-col items-start gap-3 rounded-xl border bg-card p-6"
          >
            <p className="text-sm text-muted-foreground">
              Não foi possível carregar as configurações do espaço.
            </p>
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="h-11 rounded-lg sm:h-10"
              onClick={() => void query.refetch()}
            >
              Tentar de novo
            </Button>
          </div>
        ) : (
          <SpaceSettingsSkeleton />
        )}
      </PageContainer>

      {/* Outside the owner-only sections: the transfer makes me stop being
          the owner, and the flow must still finish and close. */}
      {current ? (
        <TransferFlow
          open={transferOpen}
          onOpenChange={setTransferOpen}
          spaceName={current.space.name}
          ownerLabel={current.space.ownerLabel}
          members={candidates}
          initialMemberId={transferTo}
          finalFocus={() =>
            document.querySelector<HTMLElement>("#transfer button") ??
            document.querySelector<HTMLElement>("main h1")
          }
        />
      ) : null}
    </LazyMotion>
  )
}
