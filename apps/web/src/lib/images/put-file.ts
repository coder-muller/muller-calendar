/**
 * PUTs a blob to a signed URL with real upload progress (`fetch` has none)
 * and a way to cancel: abort the signal and the request stops, rejecting
 * with an AbortError (see `isAbortError`).
 */
export function putFile(
  url: string,
  file: Blob,
  contentType: string,
  onProgress: (progress: number) => void,
  signal: AbortSignal
) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException("Aborted", "AbortError"))
      return
    }

    const xhr = new XMLHttpRequest()
    xhr.open("PUT", url)
    xhr.setRequestHeader("Content-Type", contentType)

    const abort = () => {
      xhr.abort()
    }

    signal.addEventListener("abort", abort, { once: true })

    const cleanup = () => {
      signal.removeEventListener("abort", abort)
    }

    xhr.upload.onprogress = (event) => {
      if (!event.lengthComputable) return
      onProgress(Math.round((event.loaded / event.total) * 100))
    }
    xhr.onload = () => {
      cleanup()
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve()
        return
      }

      reject(new Error("Não foi possível enviar o arquivo. Tente novamente."))
    }
    xhr.onerror = () => {
      cleanup()
      reject(new Error("Não foi possível enviar o arquivo. Tente novamente."))
    }
    xhr.onabort = () => {
      cleanup()
      reject(new DOMException("Aborted", "AbortError"))
    }
    xhr.send(file)
  })
}

/** A cancel is not a failure: callers stay quiet about it. */
export function isAbortError(error: unknown) {
  return error instanceof DOMException
    ? error.name === "AbortError"
    : error instanceof Error && error.name === "AbortError"
}
