/**
 * Saves a file through the browser's download flow: an object URL on a
 * temporary link. The URL is revoked late, not at once: Safari and iOS start
 * the download after the click returns and need the URL until then.
 */
export function saveFile(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = fileName
  link.rel = "noopener"
  link.hidden = true
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
