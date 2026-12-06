import { useCallback, useEffect, useRef, useState } from "react"
import { randomLogoSeed, spaceLogoUrl } from "api/spaces-shared"

import { apiErrorMessage } from "@/lib/api"
import {
  clampImageCrop,
  disposeImageSource,
  exportImageBlob,
  ImageError,
  INITIAL_IMAGE_CROP,
  loadImageSource,
  type ImageCrop,
  type ImageSource,
} from "@/lib/images/crop-image"
import type { ImageOps } from "@/lib/images/image-ops"
import { preloadImage } from "@/lib/images/preload"
import { isAbortError } from "@/lib/images/put-file"
import { resolveUndo, type UndoTarget } from "@/lib/images/undo"
import { isRetryableUpload } from "@/lib/images/upload-retry"
import { toast } from "@/lib/toast"

import { KINDS, type ImageKind } from "./kinds"

export type EditorPhase = "idle" | "loading" | "cropping" | "uploading"

/** Object URLs of a closing crop or a finished upload may still be on screen. */
const RELEASE_DELAY_MS = 600

function release(url: string) {
  window.setTimeout(() => URL.revokeObjectURL(url), RELEASE_DELAY_MS)
}

/**
 * The whole life of one image field: pick a file, crop it, save (optimistic,
 * with real progress and a way to cancel), remove, draw. The surface only
 * renders what this returns.
 *
 * `quiet` is for an image that is not stored yet (a space being created):
 * saving just hands the cropped blob to `ops.upload`, with no progress ring
 * and no toast.
 */
export function useImageEditor({
  kind,
  value,
  ops,
  quiet = false,
}: {
  kind: ImageKind
  /** What is stored now: a path, a drawn logo, a legacy address or null. */
  value: string | null
  ops: ImageOps
  quiet?: boolean
}) {
  const copy = KINDS[kind]
  /** The cropped result while it uploads: shown at once (optimistic). */
  const [preview, setPreview] = useState<string | null>(null)
  const [source, setSource] = useState<ImageSource | null>(null)
  const [crop, setCropState] = useState<ImageCrop>(INITIAL_IMAGE_CROP)
  const [phase, setPhaseState] = useState<EditorPhase>("idle")
  const [progress, setProgress] = useState(0)
  const [busy, setBusy] = useState(false)
  /** The crop is being rendered to a blob, just before the upload starts. */
  const [exporting, setExporting] = useState(false)

  // Refs mirror what handlers must read synchronously: a double click, or a
  // callback in a toast, never sees a stale render.
  const latest = useRef({ ops, value, quiet })
  const phaseRef = useRef<EditorPhase>("idle")
  const sourceRef = useRef<ImageSource | null>(null)
  const previewRef = useRef<string | null>(null)
  const cropRef = useRef(crop)
  const controllerRef = useRef<AbortController | null>(null)
  const savingRef = useRef(false)
  const busyRef = useRef(false)
  const mountedRef = useRef(false)
  const retryRef = useRef<(blob: Blob) => void>(() => undefined)

  useEffect(() => {
    latest.current = { ops, value, quiet }
    cropRef.current = crop
  })

  const setPhase = useCallback((next: EditorPhase) => {
    phaseRef.current = next
    setPhaseState(next)
  }, [])

  // Leaving the page mid-way stops the bytes in flight and frees every URL.
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      controllerRef.current?.abort()
      if (sourceRef.current) disposeImageSource(sourceRef.current)
      if (previewRef.current) URL.revokeObjectURL(previewRef.current)
    }
  }, [])

  const setCrop = useCallback(
    (change: (current: ImageCrop) => ImageCrop) => {
      setCropState((current) =>
        source ? clampImageCrop(source, change(current)) : current
      )
    },
    [source]
  )

  const closeSource = useCallback(() => {
    const current = sourceRef.current
    sourceRef.current = null
    setSource(null)
    // The folding stage still shows it for a moment.
    if (current) window.setTimeout(() => disposeImageSource(current), 400)
  }, [])

  const pick = useCallback(
    async (file: File) => {
      if (phaseRef.current !== "idle") return
      setPhase("loading")
      try {
        const next = await loadImageSource(file)
        if (!mountedRef.current) {
          disposeImageSource(next)
          return
        }
        sourceRef.current = next
        setSource(next)
        setCropState(INITIAL_IMAGE_CROP)
        setPhase("cropping")
      } catch (failure) {
        setPhase("idle")
        toast.error(
          failure instanceof ImageError
            ? failure.message
            : "Não foi possível abrir esta imagem."
        )
      }
    },
    [setPhase]
  )

  const cancelCrop = useCallback(() => {
    if (savingRef.current || phaseRef.current !== "cropping") return
    closeSource()
    setPhase("idle")
  }, [closeSource, setPhase])

  const undo = useCallback(async (target: UndoTarget) => {
    try {
      await latest.current.ops.restore?.(target)
    } catch (failure) {
      toast.error(
        apiErrorMessage(failure, "Não foi possível desfazer. Tente novamente.")
      )
    }
  }, [])

  /** The success toast, with the way back when there is one. */
  const announce = useCallback(
    (message: string, previousValue: string | null, key: string | null) => {
      const target = resolveUndo(copy.slot, previousValue, key)
      const canUndo =
        latest.current.ops.restore !== undefined && target.type !== "none"
      toast.success(
        message,
        canUndo
          ? {
              action: { label: "Desfazer", onClick: () => void undo(target) },
            }
          : undefined
      )
    },
    [copy.slot, undo]
  )

  const send = useCallback(
    async (blob: Blob) => {
      if (phaseRef.current === "uploading") return
      const { ops: current, value: previous, quiet: silent } = latest.current
      const controller = new AbortController()
      controllerRef.current = controller

      let url: string | null = null
      if (silent) {
        setPhase("idle")
      } else {
        url = URL.createObjectURL(blob)
        previewRef.current = url
        setPreview(url)
        setProgress(0)
        setPhase("uploading")
      }

      try {
        const change = await current.upload(blob, {
          onProgress: setProgress,
          signal: controller.signal,
        })
        if (!silent) announce(copy.updated, previous, change.previousKey)
      } catch (failure) {
        // A cancel is not a failure: nothing to say.
        if (!isAbortError(failure)) {
          toast.error(copy.uploadFailed, {
            description: apiErrorMessage(
              failure,
              "Confira a conexão e tente de novo."
            ),
            ...(isRetryableUpload(failure)
              ? {
                  action: {
                    label: "Tentar de novo",
                    onClick: () => retryRef.current(blob),
                  },
                }
              : {}),
          })
        }
      } finally {
        controllerRef.current = null
        if (url) {
          previewRef.current = null
          release(url)
        }
        setPreview(null)
        setPhase("idle")
      }
    },
    [announce, copy.updated, copy.uploadFailed, setPhase]
  )

  useEffect(() => {
    // Same cropped blob, no second export.
    retryRef.current = (blob) => void send(blob)
  }, [send])

  const save = useCallback(async () => {
    const current = sourceRef.current
    if (!current || savingRef.current) return
    savingRef.current = true
    setExporting(true)

    let blob: Blob
    try {
      blob = await exportImageBlob(current, cropRef.current)
    } catch (failure) {
      savingRef.current = false
      setExporting(false)
      toast.error(
        failure instanceof Error
          ? failure.message
          : "Não foi possível preparar a imagem. Tente outra foto."
      )
      return
    }

    // The crop folds away now: the field shows the result while it uploads.
    closeSource()
    setExporting(false)
    savingRef.current = false
    void send(blob)
  }, [closeSource, send])

  const cancelUpload = useCallback(() => {
    controllerRef.current?.abort()
  }, [])

  const remove = useCallback(async () => {
    const { ops: current, value: previous } = latest.current
    if (!current.remove || busyRef.current) return
    busyRef.current = true
    setBusy(true)
    try {
      const change = await current.remove()
      announce(copy.removed, previous, change.previousKey)
    } catch (failure) {
      toast.error(apiErrorMessage(failure, copy.removeFailed))
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }, [announce, copy.removeFailed, copy.removed])

  const draw = useCallback(async () => {
    const { ops: current, value: previous, quiet: silent } = latest.current
    if (!current.draw || busyRef.current) return
    busyRef.current = true
    setBusy(true)
    try {
      const seed = randomLogoSeed()
      // The new logo is cached before it replaces the old one: no monogram flash.
      await preloadImage(spaceLogoUrl(seed))
      const change = await current.draw(seed)
      if (!silent) announce(copy.updated, previous, change.previousKey)
    } catch (failure) {
      toast.error(
        apiErrorMessage(failure, "Não foi possível salvar. Tente novamente.")
      )
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }, [announce, copy.updated])

  const shown = preview ?? value

  return {
    /** What the field shows: the optimistic crop while uploading. */
    shown,
    hasImage: shown !== null,
    canRemove: ops.remove !== undefined,
    canDraw: ops.draw !== undefined,
    phase,
    progress,
    busy,
    exporting,
    source,
    crop,
    setCrop,
    pick,
    cancelCrop,
    save,
    cancelUpload,
    remove,
    draw,
  }
}

export type ImageEditor = ReturnType<typeof useImageEditor>
