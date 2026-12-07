import { lazy, Suspense } from "react"
import { LazyMotion, domAnimation } from "motion/react"

import { Skeleton } from "@workspace/ui/components/skeleton"

import { ImportCardView } from "@/components/settings/import/import-card"
import { useImportFlow } from "@/components/settings/import/use-import-flow"
import type { Calendar } from "@/lib/calendar/types"
import { PageContainer } from "@/components/spaces/page-container"
import { PageHeader } from "@/components/spaces/page-header"
import { useCalendars } from "@/lib/calendar/queries"
import { can, useCurrentSpace } from "@/lib/spaces/queries"

/** Development only: worst-case data in place of the API. Not in production builds. */
const DemoLayer = import.meta.env.DEV
  ? lazy(() => import("@/components/settings/import/demo/demo-layer"))
  : null

function ImportCard({
  calendars,
  canShare,
}: {
  calendars: readonly Calendar[]
  canShare: boolean
}) {
  const flow = useImportFlow({ calendars, canShare })
  return <ImportCardView flow={flow} />
}

/**
 * Configurações › Importar: one calm card that turns into each step of
 * bringing Google Agenda in (drop, review, import, result).
 */
export function ImportPage() {
  const calendars = useCalendars().data
  const space = useCurrentSpace().data

  return (
    <PageContainer>
      <PageHeader
        title="Importar"
        description="Traga seus calendários do Google Agenda. Importar o mesmo arquivo de novo não duplica eventos."
      />
      {calendars && space ? (
        <LazyMotion features={domAnimation} strict>
          {DemoLayer ? (
            <Suspense fallback={null}>
              <DemoLayer>
                <ImportCard
                  calendars={calendars}
                  canShare={can(space.me, "calendar", "create")}
                />
              </DemoLayer>
            </Suspense>
          ) : (
            <ImportCard
              calendars={calendars}
              canShare={can(space.me, "calendar", "create")}
            />
          )}
        </LazyMotion>
      ) : (
        // The height of the empty card (dropzone and how-to), per layout.
        <Skeleton className="h-[33.75rem] w-full rounded-xl sm:h-[27.25rem]" />
      )}
    </PageContainer>
  )
}
