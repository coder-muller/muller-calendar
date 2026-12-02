import { randomLogoSeed, spaceLogoUrl } from "./shared"

/** Same generator the web's "Sortear logo" button uses, so both look alike. */
export function defaultSpaceLogo(seed: string = randomLogoSeed()): string {
  return spaceLogoUrl(seed)
}
