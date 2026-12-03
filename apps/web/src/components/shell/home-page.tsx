import { IconCalendar } from "@tabler/icons-react"

import { EmptyState } from "@/components/spaces/empty-state"
import { PageContainer } from "@/components/spaces/page-container"
import { PageHeader } from "@/components/spaces/page-header"
import { useCurrentSpace } from "@/lib/spaces/queries"

/**
 * The space's home. The calendar is not built yet, so this says so calmly
 * and keeps the space's name in view; it is replaced when the agenda lands.
 */
export function HomePage() {
  const { data } = useCurrentSpace()

  return (
    // The shell has no padding of its own: pages set their margins.
    <div className="px-4 py-6 pb-[max(env(safe-area-inset-bottom),1.5rem)] md:px-10 md:py-10">
      <PageContainer>
        <PageHeader
          title="Início"
          description={
            data ? `A agenda do ${data.space.name} aparece aqui.` : undefined
          }
        />
        <EmptyState
          icon={IconCalendar}
          title="A agenda do espaço chega em breve"
          description="Por enquanto, convide as pessoas e organize os cargos nas configurações do espaço."
          className="py-16"
        />
      </PageContainer>
    </div>
  )
}
