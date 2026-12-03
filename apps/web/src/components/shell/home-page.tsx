import { IconCalendar } from "@tabler/icons-react"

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
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-6 py-16 text-center">
          <IconCalendar aria-hidden className="size-6 text-muted-foreground" />
          <p className="text-sm font-medium">
            A agenda do espaço chega em breve
          </p>
          <p className="max-w-sm text-sm text-pretty text-muted-foreground">
            Por enquanto, convide as pessoas e organize os cargos nas
            configurações do espaço.
          </p>
        </div>
      </PageContainer>
    </div>
  )
}
