import { useRef, useState } from "react"
import {
  IconCamera,
  IconDice5,
  IconTrash,
  IconUpload,
} from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from "@workspace/ui/components/drawer"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu"
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
} from "@workspace/ui/components/popover"
import { Spinner } from "@workspace/ui/components/spinner"
import { cn } from "@workspace/ui/lib/utils"

import { CropStage, ZoomControl } from "./crop-stage"
import { UploadStatus } from "./field-parts"
import { ImageSlot } from "./image-slot"
import { KINDS, SHAPE_RADIUS } from "./kinds"
import {
  Scene,
  useInPhoneFrame,
  usePhone,
  type FieldProps,
  type SceneProps,
} from "./scene"
import { useFileDrop, useFilePicker } from "./use-file-input"
import { useImageEditor } from "./use-image-editor"

/**
 * Direction C, "Drop card": the identity row is a quiet card that is itself
 * the target for a dropped file. The avatar carries a small menu with every
 * action; the crop opens in a popover anchored to the avatar (a drawer on a
 * phone), so the row never moves.
 */
function DropCardField({ kind, initialImage, simulateFailure }: FieldProps) {
  const copy = KINDS[kind]
  const phone = usePhone()
  const framed = useInPhoneFrame()
  const editor = useImageEditor({ kind, initialImage, simulateFailure })
  const picker = useFilePicker(editor.pick)
  const idle = editor.phase === "idle"
  const uploading = editor.phase === "uploading"
  const loading = editor.phase === "loading"
  const cropping = editor.phase === "cropping" && editor.source !== null
  const drop = useFileDrop(editor.pick, !idle)

  const rootRef = useRef<HTMLDivElement>(null)
  const anchorRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)

  const [drawer, setDrawer] = useState(phone)
  if (!cropping && drawer !== phone) setDrawer(phone)

  // Closing keeps the last source in view while the exit plays.
  const [held, setHeld] = useState(editor.source)
  if (editor.source && editor.source !== held) setHeld(editor.source)
  const source = editor.source ?? held

  const focusReturn = () =>
    rootRef.current?.querySelector<HTMLElement>("[data-focus-return]") ?? null

  function close() {
    if (!editor.exporting) editor.cancelCrop()
  }

  const crop = source ? (
    <div className="flex flex-col gap-2">
      <CropStage
        source={source}
        crop={editor.crop}
        onCropChange={editor.setCrop}
        shape={copy.shape}
        label={copy.stage}
        mask={0.84}
        disabled={editor.exporting}
        stageRef={stageRef}
        className={drawer ? "mx-auto w-[min(100%,calc(100dvh-22rem))]" : ""}
      />
      <ZoomControl
        crop={editor.crop}
        onCropChange={editor.setCrop}
        disabled={editor.exporting}
      />
    </div>
  ) : null

  const buttons = (
    <div className="flex gap-2">
      <Button
        type="button"
        variant="ghost"
        disabled={editor.exporting}
        onClick={editor.cancelCrop}
        data-base-ui-swipe-ignore=""
        className="h-11 flex-1 rounded-lg sm:h-8 sm:flex-none"
      >
        Cancelar
      </Button>
      <Button
        type="button"
        disabled={editor.exporting}
        aria-busy={editor.exporting}
        onClick={() => void editor.save()}
        data-base-ui-swipe-ignore=""
        className="h-11 flex-1 rounded-lg sm:h-8 sm:flex-none"
      >
        {editor.exporting ? <Spinner aria-hidden /> : null}
        {copy.save}
      </Button>
    </div>
  )

  return (
    <div
      ref={rootRef}
      aria-busy={uploading || editor.exporting}
      className="px-4 py-4 sm:px-5"
    >
      <input {...picker.inputProps} />
      <div
        {...drop.dropProps}
        data-over={drop.over}
        className="relative flex items-center gap-4 rounded-xl border border-dashed bg-muted/30 p-3.5 transition-[scale,background-color,border-color] duration-150 ease-out data-[over=true]:border-solid data-[over=true]:border-foreground/30 data-[over=true]:bg-muted/60 motion-safe:data-[over=true]:scale-[1.01]"
      >
        <div ref={anchorRef} className="shrink-0">
          {idle ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                aria-label={`${copy.label}: ações`}
                data-focus-return=""
                className={cn(
                  "group/edit relative block cursor-pointer outline-none focus-visible:ring-3 focus-visible:ring-ring/50 motion-safe:transition-[scale] motion-safe:duration-150 motion-safe:active:scale-[0.96]",
                  SHAPE_RADIUS[copy.shape]
                )}
              >
                <ImageSlot
                  name={copy.sample.name}
                  src={editor.shown}
                  shape={copy.shape}
                  size={copy.size}
                  loading={loading}
                >
                  <span
                    aria-hidden
                    className="absolute -right-1 -bottom-1 grid size-6 place-items-center rounded-full border bg-background text-muted-foreground shadow-xs"
                  >
                    <IconCamera className="size-3.5" />
                  </span>
                </ImageSlot>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="start"
                sideOffset={8}
                className="w-auto min-w-48"
              >
                <DropdownMenuItem onClick={picker.open}>
                  <IconUpload aria-hidden />
                  {editor.hasImage ? copy.replace : copy.pick}
                </DropdownMenuItem>
                {kind === "space" ? (
                  <DropdownMenuItem onClick={() => void editor.draw()}>
                    <IconDice5 aria-hidden />
                    Sortear logo
                  </DropdownMenuItem>
                ) : null}
                {editor.hasImage ? (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      variant="destructive"
                      onClick={() => void editor.remove()}
                    >
                      <IconTrash aria-hidden />
                      {copy.remove}
                    </DropdownMenuItem>
                  </>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <ImageSlot
              name={copy.sample.name}
              src={editor.shown}
              shape={copy.shape}
              size={copy.size}
              uploading={uploading}
              progress={editor.progress}
              loading={loading}
              onCancelUpload={editor.cancelUpload}
              cancelLabel="Cancelar envio"
            />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">{copy.label}</p>
          <p className="mt-0.5 max-w-prose text-[13px] text-pretty text-muted-foreground">
            {copy.description}
          </p>
          <p className="mt-1.5 text-[13px] text-muted-foreground max-sm:hidden">
            {uploading ? (
              <UploadStatus kind={kind} progress={editor.progress} />
            ) : (
              "Arraste uma imagem para cá."
            )}
          </p>
          {uploading ? (
            <p className="mt-1.5 text-[13px] sm:hidden">
              <UploadStatus kind={kind} progress={editor.progress} />
            </p>
          ) : null}
        </div>

        <div
          aria-hidden
          data-over={drop.over}
          className="pointer-events-none absolute inset-0 grid place-items-center rounded-[inherit] bg-card/90 opacity-0 transition-opacity duration-150 ease-out data-[over=true]:opacity-100"
        >
          <span className="flex items-center gap-2 text-sm font-medium">
            <IconUpload className="size-4" />
            {copy.drop}
          </span>
        </div>
      </div>

      {drawer ? (
        <Drawer
          open={cropping}
          onOpenChange={(next) => {
            if (!next) close()
          }}
          showSwipeHandle
        >
          <DrawerContent
            initialFocus={stageRef}
            finalFocus={focusReturn}
            className={cn(
              "bg-card data-[swipe-direction=down]:rounded-t-2xl",
              framed && "mx-auto max-w-[390px]"
            )}
          >
            <div className="flex flex-col gap-3 px-4 pt-2 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)]">
              <DrawerTitle className="font-display text-base leading-tight font-medium tracking-tight">
                {copy.cropTitle}
              </DrawerTitle>
              <DrawerDescription className="sr-only">
                {copy.cropHint}
              </DrawerDescription>
              {crop}
              {buttons}
            </div>
          </DrawerContent>
        </Drawer>
      ) : (
        <Popover
          open={cropping}
          onOpenChange={(next, details) => {
            // A stray click must not throw the framing away: only Escape
            // and the buttons close it.
            if (next) return
            if (
              details.reason === "outside-press" ||
              details.reason === "focus-out"
            ) {
              return
            }
            close()
          }}
        >
          <PopoverContent
            anchor={anchorRef}
            side="bottom"
            align="start"
            sideOffset={12}
            initialFocus={stageRef}
            finalFocus={focusReturn}
            className="w-80 gap-3 rounded-xl p-3"
          >
            <div className="flex flex-col gap-0.5 px-0.5">
              <PopoverTitle className="font-display tracking-tight">
                {copy.cropTitle}
              </PopoverTitle>
              <PopoverDescription className="text-[13px]">
                {copy.cropHint}
              </PopoverDescription>
            </div>
            {crop}
            <div className="flex justify-end">{buttons}</div>
          </PopoverContent>
        </Popover>
      )}
    </div>
  )
}

export function VariantC({ simulateFailure }: SceneProps) {
  return <Scene simulateFailure={simulateFailure} Field={DropCardField} />
}
