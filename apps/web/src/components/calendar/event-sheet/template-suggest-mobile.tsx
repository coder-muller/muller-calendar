import { Suspense, useState } from "react"
import { IconTemplate } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"

import { lazyComponent } from "@/lib/lazy-component"
import type { Calendar } from "@/lib/calendar/types"
import type { Template } from "@/lib/templates/types"

// The drawer (search list and sheet) loads only where it can be used: a phone.
const drawer = lazyComponent(() =>
  import("@/components/calendar/event-sheet/template-drawer").then(
    (module) => module.TemplateDrawer
  )
)
const LazyTemplateDrawer = drawer.Component

/**
 * The phone's way in: a ghost "Modelos" button in the title row that opens a
 * drawer with a search field and every template, most used first.
 */
export function MobileTemplates({
  templates,
  calendars,
  onApply,
}: {
  templates: readonly Template[]
  calendars: readonly Calendar[]
  onApply: (template: Template) => void
}) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="absolute top-1/2 right-0 -translate-y-1/2 text-muted-foreground"
        onClick={() => setOpen(true)}
      >
        <IconTemplate aria-hidden data-icon="inline-start" />
        Modelos
      </Button>
      <Suspense fallback={null}>
        <LazyTemplateDrawer
          open={open}
          onOpenChange={setOpen}
          templates={templates}
          calendars={calendars}
          onApply={onApply}
        />
      </Suspense>
    </>
  )
}
