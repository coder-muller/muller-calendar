import { useCallback, useEffect, useRef, useState } from "react"

import {
  disposeImageSource,
  exportImageBlob,
  clampImageCrop,
  ImageError,
  INITIAL_IMAGE_CROP,
  loadImageSource,
  type ImageCrop,
  type ImageSource,
} from "@/lib/images/crop-image"
import { isAbortError } from "@/lib/images/put-file"
import { randomSpaceLogo } from "@/lib/spaces/logo"
import { toast } from "@/lib/toast"

import { KINDS, type ImageKind } from "./kinds"
import { mockUpload, wait } from "./mock-upload"

export type EditorPhase = "idle" | "loading" | "cropping" | "uploading"

/** Loads an image ahead of showing it, so a drawn logo never flashes initials. */
function preload(url: string) {
  return new Promise<void>((resolve) => {
    const image = new Image()
    image.referrerPolicy = "no-referrer"
    image.addEventListener("load", () => resolve())
    image.addEventListener("error", () => resolve())
    image.src = url
    setTimeout(resolve, 1500)
  })
}

function revoke(url: string | null) {
  if (url?.startsWith("blob:")) URL.revokeObjectURL(url)
}

/**
 * The whole life of one image field, shared by every direction so only the
 * surface differs: pick a file, crop it, save (optimistic, with progress and
 * a way to cancel), remove, draw. The upload is mocked.
 */
export function useImageEditor({
  kind,
  initialImage,
  simulateFailure,
}: {
  kind: ImageKind
  initialImage: string | null
  simulateFailure: boolean
}) {
  const copy = KINDS[kind]
  const [image, setImage] = useState<string | null>(initialImage)
  /** The cropped result while it uploads: shown at once (optimistic). */
  const [preview, setPreview] = useState<string | null>(null)
  const [source, setSource] = useState<ImageSource | null>(null)
  const [crop, setCropState] = useState<ImageCrop>(INITIAL_IMAGE_CROP)
  const [phase, setPhase] = useState<EditorPhase>("idle")
  const [progress, setProgress] = useState(0)
  const [busy, setBusy] = useState(false)
  /** The crop is being rendered to a blob, just before the upload starts. */
  const [exporting, setExporting] = useState(false)

  const failRef = useRef(simulateFailure)
  const controllerRef = useRef<AbortController | null>(null)
  const imageRef = useRef(image)
  const sourceRef = useRef(source)
  const previewRef = useRef(preview)
  const retryRef = useRef<(blob: Blob) => void>(() => undefined)

  useEffect(() => {
    failRef.current = simulateFailure
    imageRef.current = image
    sourceRef.current = source
    previewRef.current = preview
  })

  // Leaving the page mid-way stops the upload and frees every object URL.
  useEffect(
    () => () => {
      controllerRef.current?.abort()
      if (sourceRef.current) disposeImageSource(sourceRef.current)
      revoke(previewRef.current)
      revoke(imageRef.current)
    },
    []
  )

  const setCrop = useCallback(
    (change: (current: ImageCrop) => ImageCrop) => {
      setCropState((current) =>
        source ? clampImageCrop(source, change(current)) : current
      )
    },
    [source]
  )

  const pick = useCallback(
    async (file: File) => {
      if (phase === "uploading" || phase === "loading") return
      setPhase("loading")
      try {
        const next = await loadImageSource(file)
        if (sourceRef.current) disposeImageSource(sourceRef.current)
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
    [phase]
  )

  const cancelCrop = useCallback(() => {
    if (sourceRef.current) disposeImageSource(sourceRef.current)
    setSource(null)
    setPhase("idle")
  }, [])

  const send = useCallback(
    async (blob: Blob) => {
      const url = URL.createObjectURL(blob)
      const controller = new AbortController()
      controllerRef.current = controller
      setPreview(url)
      setProgress(0)
      setPhase("uploading")

      try {
        await mockUpload(blob, {
          onProgress: setProgress,
          signal: controller.signal,
          fail: failRef.current,
        })
        revoke(imageRef.current)
        setImage(url)
        setPreview(null)
      } catch (failure) {
        revoke(url)
        setPreview(null)
        if (!isAbortError(failure)) {
          toast.error(copy.uploadFailed, {
            description: "Confira a conexão e tente de novo.",
            action: {
              label: "Tentar de novo",
              onClick: () => retryRef.current(blob),
            },
          })
        }
      } finally {
        controllerRef.current = null
        setPhase("idle")
      }
    },
    [copy.uploadFailed]
  )

  useEffect(() => {
    retryRef.current = (blob) => void send(blob)
  }, [send])

  const save = useCallback(async () => {
    const current = sourceRef.current
    if (!current || exporting) return
    let blob: Blob
    setExporting(true)
    try {
      blob = await exportImageBlob(current, crop)
    } catch (failure) {
      setExporting(false)
      toast.error(
        failure instanceof Error
          ? failure.message
          : "Não foi possível preparar a imagem. Tente outra foto."
      )
      return
    }
    // The crop closes now: the field shows the result while it uploads.
    disposeImageSource(current)
    setSource(null)
    setExporting(false)
    void send(blob)
  }, [crop, exporting, send])

  const cancelUpload = useCallback(() => {
    controllerRef.current?.abort()
  }, [])

  const remove = useCallback(async () => {
    const previous = imageRef.current
    setBusy(true)
    try {
      await wait(400)
      if (failRef.current) throw new Error("falhou")
      setImage(null)
      toast.success(copy.removed, {
        action: { label: "Desfazer", onClick: () => setImage(previous) },
      })
    } catch {
      toast.error("Não foi possível remover. Tente novamente.")
    } finally {
      setBusy(false)
    }
  }, [copy.removed])

  const draw = useCallback(async () => {
    const previous = imageRef.current
    setBusy(true)
    try {
      const next = randomSpaceLogo()
      await preload(next)
      await wait(250)
      if (failRef.current) throw new Error("falhou")
      setImage(next)
      toast.success("Logo atualizado", {
        action: { label: "Desfazer", onClick: () => setImage(previous) },
      })
    } catch {
      toast.error("Não foi possível salvar. Tente novamente.")
    } finally {
      setBusy(false)
    }
  }, [])

  return {
    /** What the field shows: the optimistic crop while uploading. */
    shown: preview ?? image,
    hasImage: (preview ?? image) !== null,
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
