import { useRef, useState, type ReactNode } from "react"
import { IconUpload } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@workspace/ui/components/dialog"
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from "@workspace/ui/components/drawer"
import { Spinner } from "@workspace/ui/components/spinner"
import { cn } from "@workspace/ui/lib/utils"

import { CropStage, ZoomControl } from "./crop-stage"
import { DrawButton, RemoveButton, UploadStatus } from "./field-parts"
import { EditOverlay, ImageSlot } from "./image-slot"
import { KINDS, SHAPE_RADIUS } from "./kinds"
import {
  Scene,
  useInPhoneFrame,
  usePhone,
  type FieldProps,
  type SceneProps,
} from "./scene"
import { useFileDrop, useFilePicker } from "./use-file-input"
import { useImageEditor, type ImageEditor } from "./use-image-editor"

/**
 * The crop, as a compact dialog or, on a phone, a bottom drawer. A big mask
 * on a big stage, the zoom under it, two buttons. Saving closes it at once:
 * the field takes over with the result and the progress.
 */
function CropSurface({
  kind,
  editor,
  drawer,
  framed,
  stageRef,
  focusReturn,
}: {
  kind: FieldProps["kind"]
  editor: ImageEditor
  drawer: boolean
  framed: boolean
  stageRef: React.RefObject<HTMLDivElement | null>
  focusReturn: () => HTMLElement | null
}) {
  const copy = KINDS[kind]
  const open = editor.phase === "cropping" && editor.source !== null

  function onOpenChange(next: boolean) {
    // Mid-export there is nothing to go back to; the save is already on.
    if (!next && !editor.exporting) editor.cancelCrop()
  }

  // Closing keeps the last source in view while the exit plays.
  const [held, setHeld] = useState(editor.source)
  if (editor.source && editor.source !== held) setHeld(editor.source)
  const source = editor.source ?? held

  const body: ReactNode = source ? (
    <div className="flex flex-col gap-3">
      <CropStage
        source={source}
        crop={editor.crop}
        onCropChange={editor.setCrop}
        shape={copy.shape}
        label={copy.stage}
        mask={0.86}
        disabled={editor.exporting}
        stageRef={stageRef}
        className={cn(
          "mx-auto",
          drawer ? "w-[min(100%,calc(100dvh-23rem))]" : "max-w-80"
        )}
      />
      <ZoomControl
        crop={editor.crop}
        onCropChange={editor.setCrop}
        disabled={editor.exporting}
      />
    </div>
  ) : null

  const footer = (
    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <Button
        type="button"
        variant="outline"
        disabled={editor.exporting}
        onClick={editor.cancelCrop}
        data-base-ui-swipe-ignore=""
        className="h-11 rounded-lg sm:h-9"
      >
        Cancelar
      </Button>
      <Button
        type="button"
        disabled={editor.exporting}
        aria-busy={editor.exporting}
        onClick={() => void editor.save()}
        data-base-ui-swipe-ignore=""
        className="h-11 rounded-lg sm:h-9"
      >
        {editor.exporting ? <Spinner aria-hidden /> : null}
        {copy.save}
      </Button>
    </div>
  )

  if (drawer) {
    return (
      <Drawer open={open} onOpenChange={onOpenChange} showSwipeHandle>
        <DrawerContent
          initialFocus={stageRef}
          finalFocus={focusReturn}
          className={cn(
            "bg-card data-[swipe-direction=down]:rounded-t-2xl",
            framed && "mx-auto max-w-[390px]"
          )}
        >
          <div className="flex flex-col gap-4 px-4 pt-2 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)]">
            <div className="flex flex-col gap-1">
              <DrawerTitle className="font-display text-base leading-tight font-medium tracking-tight">
                {copy.cropTitle}
              </DrawerTitle>
              <DrawerDescription className="text-sm text-muted-foreground">
                {copy.cropHint}
              </DrawerDescription>
            </div>
            {body}
            {footer}
          </div>
        </DrawerContent>
      </Drawer>
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        initialFocus={stageRef}
        finalFocus={focusReturn}
        className="gap-4 p-5 sm:max-w-sm"
      >
        <div className="flex flex-col gap-1">
          <DialogTitle className="font-display text-base leading-tight font-medium tracking-tight">
            {copy.cropTitle}
          </DialogTitle>
          <DialogDescription>{copy.cropHint}</DialogDescription>
        </div>
        {body}
        {footer}
      </DialogContent>
    </Dialog>
  )
}

/**
 * Direction B, "Focused dialog": the row stays a calm row; choosing a file
 * opens one focused surface for the crop and nothing else, then gets out of
 * the way. The upload is optimistic, in the row, with a ring you can click.
 */
function DialogField({ kind, initialImage, simulateFailure }: FieldProps) {
  const copy = KINDS[kind]
  const phone = usePhone()
  const framed = useInPhoneFrame()
  const editor = useImageEditor({ kind, initialImage, simulateFailure })
  const picker = useFilePicker(editor.pick)
  const idle = editor.phase === "idle"
  const uploading = editor.phase === "uploading"
  const loading = editor.phase === "loading"
  const drop = useFileDrop(editor.pick, !idle)

  const rootRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)

  // The surface type is fixed when it opens: a rotation must not swap it.
  const [drawer, setDrawer] = useState(phone)
  if (editor.phase !== "cropping" && drawer !== phone) setDrawer(phone)

  const slot = (
    <ImageSlot
      name={copy.sample.name}
      src={editor.shown}
      shape={copy.shape}
      size={copy.size}
      uploading={uploading}
      progress={editor.progress}
      loading={loading}
      dropActive={drop.over}
      onCancelUpload={editor.cancelUpload}
      cancelLabel="Cancelar envio"
    >
      {idle ? <EditOverlay shape={copy.shape} /> : null}
    </ImageSlot>
  )

  const actions = uploading ? (
    <UploadStatus kind={kind} progress={editor.progress} />
  ) : (
    <>
      {kind === "space" ? (
        <DrawButton editor={editor} disabled={!idle} />
      ) : null}
      {editor.hasImage ? (
        <RemoveButton kind={kind} editor={editor} disabled={!idle} />
      ) : null}
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={!idle}
        onClick={picker.open}
        className={cn("rounded-lg", phone ? "h-11" : "mr-1.5")}
      >
        {loading ? (
          <Spinner aria-hidden />
        ) : (
          <IconUpload aria-hidden data-icon="inline-start" />
        )}
        {editor.hasImage ? copy.replace : copy.pick}
      </Button>
    </>
  )

  return (
    <div
      ref={rootRef}
      {...drop.dropProps}
      aria-busy={uploading || editor.exporting}
      data-over={drop.over}
      className={cn(
        "flex min-h-17 gap-4 px-4 py-4 transition-colors duration-150 ease-out data-[over=true]:bg-muted/40 sm:px-5",
        phone ? "flex-wrap items-center" : "items-center"
      )}
    >
      <input {...picker.inputProps} />

      <div
        className={cn("min-w-0", phone ? "order-2 flex-1 basis-40" : "flex-1")}
      >
        <p className="text-sm font-medium">{copy.label}</p>
        <p className="mt-0.5 max-w-prose text-[13px] text-pretty text-muted-foreground">
          {copy.description}
        </p>
      </div>

      <div
        className={cn(
          "flex items-center gap-1",
          phone ? "order-3 w-full basis-full justify-end" : "shrink-0"
        )}
      >
        {actions}
      </div>

      <div className={cn("shrink-0", phone ? "order-1" : "order-last")}>
        {idle ? (
          <button
            type="button"
            aria-label={editor.hasImage ? copy.replace : copy.pick}
            data-focus-return=""
            onClick={picker.open}
            className={cn(
              "group/edit cursor-pointer outline-none focus-visible:ring-3 focus-visible:ring-ring/50 motion-safe:transition-[scale] motion-safe:duration-150 motion-safe:active:scale-[0.96]",
              SHAPE_RADIUS[copy.shape]
            )}
          >
            {slot}
          </button>
        ) : (
          slot
        )}
      </div>

      <CropSurface
        kind={kind}
        editor={editor}
        drawer={drawer}
        framed={framed}
        stageRef={stageRef}
        focusReturn={() =>
          rootRef.current?.querySelector<HTMLElement>("[data-focus-return]") ??
          null
        }
      />
    </div>
  )
}

export function VariantB({ simulateFailure }: SceneProps) {
  return <Scene simulateFailure={simulateFailure} Field={DialogField} />
}
