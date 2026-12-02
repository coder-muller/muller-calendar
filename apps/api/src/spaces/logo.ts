/** Same generator the web's "random logo" button uses, so both look alike. */
export function defaultSpaceLogo(seed: string = crypto.randomUUID()): string {
  return `https://api.dicebear.com/10.x/squircles/svg?seed=${encodeURIComponent(seed)}`
}
