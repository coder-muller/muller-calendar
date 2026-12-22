import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import { IconPlus } from "@tabler/icons-react"
import { LazyMotion, domMax } from "motion/react"
import { canBeTemplateCalendar } from "api/templates-shared"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@workspace/ui/components/alert-dialog"
import { Button } from "@workspace/ui/components/button"
import { Skeleton } from "@workspace/ui/components/skeleton"

import { PageContainer } from "@/components/spaces/page-container"
import { PageHeader } from "@/components/spaces/page-header"
import { apiErrorMessage } from "@/lib/api"
import { useCalendars } from "@/lib/calendar/queries"
import { whenIdle } from "@/lib/idle"
import { useCan, useCurrentSpace } from "@/lib/spaces/queries"
import { useDeleteTemplate } from "@/lib/templates/mutations"
import { useTemplates } from "@/lib/templates/queries"
import type { Template } from "@/lib/templates/types"
import { toast } from "@/lib/toast"

import {
  LazyTemplateEditor,
  LazyTemplatePeek,
  LazyTemplateShell,
  preloadTemplateParts,
  whenTemplatePartsReady,
} from "./lazy-template-parts"
import { TEMPLATE_NAME_ID } from "./parts"
import { TemplatesHelpButton } from "./templates-help-button"
import { TemplatesSection } from "./templates-section"

type Target = { kind: "new" } | { kind: "edit"; id: string }

const PANEL_DESCRIPTION =
  "Calendário, título e descrição de um evento que se repete."

export function TemplatesPage() {
  const current = useCurrentSpace()
  const templatesQuery = useTemplates()
  const calendarsQuery = useCalendars()
  const canCreate = useCan("template", "create")
  const canUpdate = useCan("template", "update")
  const canDelete = useCan("template", "delete")
  const remove = useDeleteTemplate()

  const listRef = useRef<HTMLUListElement>(null)
  const newButton = useRef<HTMLButtonElement>(null)
  // Row buttons by template id: focus returns to the row a panel came from.
  const rowButtons = useRef(new Map<string, HTMLButtonElement>())
  const dirtyRef = useRef(false)
  const keepEditingRef = useRef<HTMLButtonElement>(null)
  // Edits the editor held when it left the screen.
  const lostEditsRef = useRef(false)
  // The panel keeps showing its template while it closes, so the content does
  // not vanish mid-exit; `open` drives the container.
  const [target, setTarget] = useState<Target | null>(null)
  const [open, setOpen] = useState(false)
  const [discardOpen, setDiscardOpen] = useState(false)
  // The template being edited that someone else deleted.
  const [goneId, setGoneId] = useState<string | null>(null)

  const data = templatesQuery.data
  const me = current.data?.me
  const failed =
    (templatesQuery.isError && !data) ||
    (current.isError && !current.data) ||
    (calendarsQuery.isError && !calendarsQuery.data)

  const calendars = calendarsQuery.data
  const colors = useMemo(
    () => new Map((calendars ?? []).map((item) => [item.id, item.color])),
    [calendars]
  )
  const options = useMemo(
    () =>
      (calendars ?? [])
        .filter(canBeTemplateCalendar)
        .map(({ id, name, color }) => ({ id, name, color })),
    [calendars]
  )

  const registerButton = useCallback(
    (id: string, node: HTMLButtonElement | null) => {
      if (node) rowButtons.current.set(id, node)
      else rowButtons.current.delete(id)
    },
    []
  )

  // The panel loads after first paint and on intent, so the first open finds
  // it in memory and animates as a bundled one would.
  useEffect(() => whenIdle(preloadTemplateParts), [])

  const openTarget = useCallback((next: Target) => {
    // Opens at once when the code is there; else right after it arrives.
    whenTemplatePartsReady(() => {
      dirtyRef.current = false
      lostEditsRef.current = false
      setGoneId(null)
      setTarget(next)
      setOpen(true)
    })
  }, [])
  const openRow = useCallback(
    (id: string) => openTarget({ kind: "edit", id }),
    [openTarget]
  )
  const openNew = useCallback(() => openTarget({ kind: "new" }), [openTarget])

  // The discard question closes with the panel: its "Descartar" button is a
  // plain button, not a dialog close.
  const closeNow = useCallback(() => {
    dirtyRef.current = false
    setDiscardOpen(false)
    setOpen(false)
  }, [])
  const requestClose = useCallback(() => {
    if (dirtyRef.current) setDiscardOpen(true)
    else closeNow()
  }, [closeNow])
  const setDirty = useCallback((dirty: boolean) => {
    dirtyRef.current = dirty
  }, [])

  // The editor leaves: no edits left to ask about. If it left because the
  // permission to edit was revoked, `lostEditsRef` tells the effect below.
  const editorGone = useCallback((wasDirty: boolean) => {
    dirtyRef.current = false
    lostEditsRef.current = wasDirty
  }, [])
  useEffect(() => {
    if (canUpdate || !lostEditsRef.current) return
    lostEditsRef.current = false
    toast("Seu acesso a modelos mudou")
  }, [canUpdate])

  const found =
    target?.kind === "edit"
      ? data?.find((item) => item.id === target.id)
      : undefined
  // Someone else may delete the template while its panel is open: the panel
  // keeps the last view of that same template and closes, so its exit still
  // plays. Keyed by id, a vanished target never shows another template.
  const [lastFound, setLastFound] = useState<{
    id: string
    template: Template
  } | null>(null)
  if (found && found !== lastFound?.template) {
    setLastFound({ id: found.id, template: found })
  }
  const editing =
    target?.kind === "edit"
      ? (found ?? (lastFound?.id === target.id ? lastFound.template : null))
      : null
  const vanished = open && !!data && target?.kind === "edit" && !found
  // Our own delete closes the panel first, so `open` is already false then.
  if (vanished) {
    setOpen(false)
    setDiscardOpen(false)
    setGoneId(target.id)
  }
  useEffect(() => {
    if (!goneId) return
    dirtyRef.current = false
    toast("Este modelo foi excluído por outra pessoa")
  }, [goneId])

  async function deleteTemplate(template: Template) {
    closeNow()
    try {
      await remove.mutateAsync({ id: template.id })
      toast.success("Modelo excluído")
    } catch (error) {
      toast.error(
        apiErrorMessage(
          error,
          "Não foi possível excluir o modelo. Tente de novo."
        )
      )
    }
  }

  const panelTitle =
    target?.kind === "new"
      ? "Novo modelo"
      : canUpdate
        ? `Editar ${editing?.name ?? "modelo"}`
        : (editing?.name ?? "Modelo")

  return (
    <LazyMotion features={domMax} strict>
      <PageContainer>
        <PageHeader
          title="Modelos"
          titleAside={<TemplatesHelpButton />}
          description="Modelos deixam eventos que se repetem prontos em poucos toques: calendário, título e descrição, com campos para preencher."
          actions={
            canCreate ? (
              <Button
                ref={newButton}
                className="max-md:h-11"
                onClick={openNew}
                onPointerEnter={preloadTemplateParts}
                onFocus={preloadTemplateParts}
              >
                <IconPlus aria-hidden />
                Novo modelo
              </Button>
            ) : null
          }
        />

        {failed ? (
          <div
            role="alert"
            className="flex flex-col items-start gap-3 border-t py-8"
          >
            <div className="flex flex-col gap-1">
              <p className="text-sm font-medium">
                Não foi possível carregar os modelos
              </p>
              <p className="text-sm text-muted-foreground">
                Verifique sua conexão e tente de novo.
              </p>
            </div>
            <Button
              variant="outline"
              className="max-md:h-11"
              onClick={() => {
                void templatesQuery.refetch()
                void current.refetch()
                void calendarsQuery.refetch()
              }}
            >
              Tentar de novo
            </Button>
          </div>
        ) : !data || !me ? (
          <TemplatesSkeleton />
        ) : (
          <div
            className="flex animate-quiet-fade flex-col gap-10"
            onPointerOver={preloadTemplateParts}
            onFocus={preloadTemplateParts}
          >
            <TemplatesSection
              templates={data}
              colors={colors}
              canCreate={canCreate}
              listRef={listRef}
              registerButton={registerButton}
              onOpen={openRow}
              onCreate={openNew}
              onIntent={preloadTemplateParts}
            />
          </div>
        )}
      </PageContainer>

      <Suspense fallback={null}>
        {target && (target.kind === "new" || editing) ? (
          <LazyTemplateShell
            open={open}
            onOpenChange={(next) => {
              if (next) setOpen(true)
              else requestClose()
            }}
            onClosed={() => setTarget(null)}
            initialFocus={() => {
              const fine = window.matchMedia("(pointer: fine)").matches
              const name = document.getElementById(TEMPLATE_NAME_ID)
              return target.kind === "new" && fine && name ? name : true
            }}
            finalFocus={() => {
              const row =
                target.kind === "edit"
                  ? rowButtons.current.get(target.id)
                  : undefined
              if (row?.isConnected) return row
              return (
                (target.kind === "new" ? newButton.current : null) ??
                listRef.current
              )
            }}
            title={panelTitle}
            description={PANEL_DESCRIPTION}
          >
            {target.kind === "new" || canUpdate ? (
              <LazyTemplateEditor
                key={target.kind === "edit" ? target.id : "new"}
                template={editing}
                calendars={options}
                calendarsLoading={calendarsQuery.isPending}
                canDelete={canDelete}
                onDirtyChange={setDirty}
                onUnmount={editorGone}
                onClose={closeNow}
                onRequestClose={requestClose}
                onDelete={(template) => void deleteTemplate(template)}
              />
            ) : editing ? (
              <LazyTemplatePeek
                template={editing}
                calendar={
                  editing.calendarId
                    ? options.find((item) => item.id === editing.calendarId)
                    : undefined
                }
                onClose={closeNow}
              />
            ) : null}
          </LazyTemplateShell>
        ) : null}
      </Suspense>

      <AlertDialog open={discardOpen} onOpenChange={setDiscardOpen}>
        <AlertDialogContent size="sm" initialFocus={keepEditingRef}>
          <AlertDialogHeader>
            <AlertDialogTitle>Descartar alterações?</AlertDialogTitle>
            <AlertDialogDescription>
              O que você mudou neste modelo ainda não foi salvo.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {/* Stacked, the main action first; focus starts on the safe one. */}
          <AlertDialogFooter className="group-data-[size=sm]/alert-dialog-content:grid-cols-1">
            <AlertDialogAction
              variant="destructive"
              size="lg"
              className="h-11 w-full rounded-lg px-4 sm:h-10"
              onClick={closeNow}
            >
              Descartar
            </AlertDialogAction>
            <AlertDialogCancel
              ref={keepEditingRef}
              size="lg"
              className="h-11 w-full rounded-lg px-4 sm:h-10"
            >
              Continuar editando
            </AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </LazyMotion>
  )
}

/** Same bones as the list (64px rows), so the data lands without a shift. */
function TemplatesSkeleton() {
  return (
    <div className="flex flex-col gap-2.5" aria-busy aria-label="Carregando">
      <div className="flex min-h-9 items-center px-0.5">
        <Skeleton className="h-4 w-36" />
      </div>
      <div className="divide-y overflow-hidden rounded-xl border bg-card">
        {Array.from({ length: 4 }, (_, index) => (
          <div
            key={index}
            className="flex min-h-16 items-center gap-3 px-4 py-3 sm:px-5 md:gap-3.5"
          >
            <Skeleton className="size-2.5 shrink-0 rounded-full" />
            <div className="flex min-w-0 flex-1 flex-col">
              <div className="flex h-5 items-center">
                <Skeleton className="h-3.5 w-40 max-w-full" />
              </div>
              <div className="flex h-5 items-center">
                <Skeleton className="h-3 w-56 max-w-full" />
              </div>
            </div>
            <Skeleton className="h-3 w-14 max-sm:hidden" />
            <span aria-hidden className="size-4 shrink-0" />
          </div>
        ))}
      </div>
    </div>
  )
}
