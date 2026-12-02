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
    <PageContainer>
      <PageHeader
        title="Início"
        description={
          data ? `Visão geral do espaço ${data.space.name}.` : undefined
        }
      />
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-6 py-16 text-center">
        <IconCalendar aria-hidden className="size-6 text-muted-foreground" />
        <p className="text-sm font-medium">A agenda do espaço chega em breve</p>
        <p className="max-w-sm text-sm text-pretty text-muted-foreground">
          Por enquanto, convide as pessoas e organize os cargos em Membros e
          Cargos.
        </p>
      </div>
    </PageContainer>
  )
}
