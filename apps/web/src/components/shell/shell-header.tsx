import { useLocation } from "@tanstack/react-router"

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@workspace/ui/components/breadcrumb"
import { Separator } from "@workspace/ui/components/separator"
import { SidebarTrigger } from "@workspace/ui/components/sidebar"
import { Skeleton } from "@workspace/ui/components/skeleton"

import { PAGE_TITLES } from "@/components/shell/nav"
import { useCurrentSpace } from "@/lib/spaces/queries"

/**
 * The strip above every page: the sidebar toggle and "Espaço › Página".
 * Pages put their own `h1` below; this is wayfinding, not a title.
 */
export function ShellHeader() {
  const pathname = useLocation({ select: (location) => location.pathname })
  const { data } = useCurrentSpace()
  const page = PAGE_TITLES[pathname]

  return (
    <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 border-b bg-background/90 px-3 backdrop-blur supports-backdrop-filter:bg-background/70 md:h-12 md:px-4">
      <SidebarTrigger
        aria-label="Alternar menu lateral"
        className="-ml-1 max-md:size-11"
      />
      <Separator orientation="vertical" className="mx-1 data-vertical:h-4" />
      <Breadcrumb className="min-w-0">
        <BreadcrumbList className="flex-nowrap">
          <BreadcrumbItem className="min-w-0">
            {data ? (
              <span className="truncate text-muted-foreground">
                {data.space.name}
              </span>
            ) : (
              <Skeleton className="h-4 w-24" />
            )}
          </BreadcrumbItem>
          {page ? (
            <>
              <BreadcrumbSeparator />
              <BreadcrumbItem className="shrink-0">
                <BreadcrumbPage>{page}</BreadcrumbPage>
              </BreadcrumbItem>
            </>
          ) : null}
        </BreadcrumbList>
      </Breadcrumb>
    </header>
  )
}
