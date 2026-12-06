import { useEffect, useRef } from "react"
import { AnimatePresence, m, useReducedMotion } from "motion/react"
import { IconUpload } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import { Spinner } from "@workspace/ui/components/spinner"
import { cn } from "@workspace/ui/lib/utils"

import { EASE_OUT_STRONG } from "@/lib/motion"

import { CropPreview, CropStage, ZoomControl } from "./crop-stage"
import { DrawButton, RemoveButton, UploadStatus } from "./field-parts"
import { EditOverlay, ImageSlot } from "./image-slot"
import { KINDS, SHAPE_RADIUS } from "./kinds"
import { Scene, usePhone, type FieldProps, type SceneProps } from "./scene"
import { useFileDrop, useFilePicker } from "./use-file-input"
import { useImageEditor } from "./use-image-editor"

/**
 * Direction A, "Inline": no modal. The row itself becomes the crop stage:
 * it unfolds below the avatar, which turns into a live preview of the crop,
 * and folds back on save, leaving the thin progress ring on the avatar.
 */
function InlineField({ kind, initialImage, simulateFailure }: FieldProps) {
  const copy = KINDS[kind]
  const phone = usePhone()
  const reduce = useReducedMotion() ?? false
  const editor = useImageEditor({ kind, initialImage, simulateFailure })
  const picker = useFilePicker(editor.pick)

  const cropping = editor.phase === "cropping" && editor.source !== null
  const uploading = editor.phase === "uploading"
  const loading = editor.phase === "loading"
  const idle = editor.phase === "idle"
  const drop = useFileDrop(editor.pick, !idle)

  const triggerRef = useRef<HTMLButtonElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const wasCropping = useRef(false)

  // Focus follows the stage: in when it opens, back to the avatar (or to the
  // cancel button, while it uploads) when it folds away.
  useEffect(() => {
    if (cropping) {
      stageRef.current?.focus({ preventScroll: true })
    } else if (wasCropping.current) {
      ;(triggerRef.current ?? cancelRef.current)?.focus({ preventScroll: true })
    }
    wasCropping.current = cropping
  }, [cropping])

  const open = !reduce
  const region = {
    initial: open ? { height: 0, opacity: 0 } : { opacity: 0 },
    animate: open
      ? {
          height: "auto",
          opacity: 1,
          transition: { duration: 0.26, ease: EASE_OUT_STRONG },
        }
      : { opacity: 1, transition: { duration: 0.12 } },
    exit: open
      ? {
          height: 0,
          opacity: 0,
          transition: { duration: 0.18, ease: EASE_OUT_STRONG },
        }
      : { opacity: 0, transition: { duration: 0.1 } },
  }

  const slot = cropping ? (
    <div
      className={cn("size-16 overflow-hidden", SHAPE_RADIUS[copy.shape])}
      style={{ width: copy.size, height: copy.size }}
    >
      <CropPreview
        source={editor.source!}
        crop={editor.crop}
        shape={copy.shape}
        className="size-full"
      />
    </div>
  ) : (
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

  return (
    <div
      {...drop.dropProps}
      aria-busy={uploading || editor.exporting}
      data-over={drop.over}
      className="px-4 py-4 transition-colors duration-150 ease-out data-[over=true]:bg-muted/40 sm:px-5"
    >
      <input {...picker.inputProps} />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        {idle ? (
          <button
            ref={triggerRef}
            type="button"
            aria-label={editor.hasImage ? copy.replace : copy.pick}
            onClick={picker.open}
            className={cn(
              "group/edit shrink-0 cursor-pointer outline-none focus-visible:ring-3 focus-visible:ring-ring/50 motion-safe:transition-[scale] motion-safe:duration-150 motion-safe:active:scale-[0.96]",
              SHAPE_RADIUS[copy.shape]
            )}
          >
            {slot}
          </button>
        ) : (
          slot
        )}

        <div className="min-w-0 flex-1 basis-44">
          <p className="text-sm font-medium">{copy.label}</p>
          <p className="mt-0.5 max-w-prose text-[13px] text-pretty text-muted-foreground">
            {copy.description}
          </p>
        </div>

        <div
          className={cn(
            "flex shrink-0 items-center gap-1",
            phone && "w-full basis-full"
          )}
        >
          {uploading ? (
            <>
              <UploadStatus kind={kind} progress={editor.progress} />
              {editor.progress < 100 ? (
                <Button
                  ref={cancelRef}
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={editor.cancelUpload}
                  className="rounded-lg max-sm:h-11"
                >
                  Cancelar
                </Button>
              ) : null}
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!idle}
                onClick={picker.open}
                className={cn(
                  "rounded-lg",
                  phone ? "h-11 flex-1" : "max-sm:h-11"
                )}
              >
                {loading ? (
                  <Spinner aria-hidden />
                ) : (
                  <IconUpload aria-hidden data-icon="inline-start" />
                )}
                {editor.hasImage ? copy.replace : copy.pick}
              </Button>
              {kind === "space" ? (
                <DrawButton editor={editor} disabled={!idle} />
              ) : null}
              {editor.hasImage ? (
                <RemoveButton kind={kind} editor={editor} disabled={!idle} />
              ) : null}
            </>
          )}
        </div>
      </div>

      <AnimatePresence initial={false}>
        {cropping ? (
          <m.fieldset
            key="crop"
            aria-label={copy.cropTitle}
            initial={region.initial}
            animate={region.animate}
            exit={region.exit}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.stopPropagation()
                editor.cancelCrop()
              }
            }}
            className="m-0 -mx-1 min-w-0 overflow-hidden border-0 px-1 py-0"
          >
            <div className="flex flex-col gap-5 pt-5 pb-1 sm:flex-row">
              <m.div
                initial={reduce ? false : { scale: 0.4, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ duration: 0.26, ease: EASE_OUT_STRONG }}
                style={{ transformOrigin: "0% 0%" }}
                className="w-full shrink-0 sm:w-64"
              >
                <CropStage
                  source={editor.source!}
                  crop={editor.crop}
                  onCropChange={editor.setCrop}
                  shape={copy.shape}
                  label={copy.stage}
                  disabled={editor.exporting}
                  stageRef={stageRef}
                />
              </m.div>
              <div className="flex min-w-0 flex-1 flex-col justify-between gap-5">
                <div className="flex flex-col gap-3">
                  <div>
                    <p className="text-sm font-medium">{copy.cropTitle}</p>
                    <p className="mt-0.5 text-[13px] text-pretty text-muted-foreground">
                      {copy.cropHint}
                    </p>
                  </div>
                  <ZoomControl
                    crop={editor.crop}
                    onCropChange={editor.setCrop}
                    disabled={editor.exporting}
                  />
                </div>
                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={editor.exporting}
                    onClick={editor.cancelCrop}
                    className="h-11 rounded-lg sm:h-9"
                  >
                    Cancelar
                  </Button>
                  <Button
                    type="button"
                    disabled={editor.exporting}
                    aria-busy={editor.exporting}
                    onClick={() => void editor.save()}
                    className="h-11 rounded-lg sm:h-9"
                  >
                    {editor.exporting ? <Spinner aria-hidden /> : null}
                    {copy.save}
                  </Button>
                </div>
              </div>
            </div>
          </m.fieldset>
        ) : null}
      </AnimatePresence>
    </div>
  )
}

export function VariantA({ simulateFailure }: SceneProps) {
  return <Scene simulateFailure={simulateFailure} Field={InlineField} />
}
