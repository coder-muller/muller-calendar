import {
  IMAGE_PATH_PREFIX,
  type ImageContentType,
  IMAGE_CONTENT_TYPES,
} from "./shared"

export type ImageSlot = "avatar" | "logo"
type ImageExtension = "webp" | "jpg"

/** `{scope}/{ownerId}/{folder}/{uuid}.{ext}`: one entry per kind of image. */
const SLOTS = {
  avatar: { scope: "users", folder: "avatar" },
  logo: { scope: "spaces", folder: "logo" },
} as const satisfies Record<ImageSlot, { scope: string; folder: string }>

const SLOT_NAMES: ImageSlot[] = ["avatar", "logo"]

/** The bytes of a key never change; who may see them does. */
export const IMAGE_CACHE_CONTROL = "private, max-age=604800, immutable"

const TMP_PREFIX = "tmp/"
const OWNER_ID = "[a-zA-Z0-9_-]{1,128}"
const OBJECT_ID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"
const KEY_PATTERN = new RegExp(
  `^(users|spaces)/(${OWNER_ID})/(avatar|logo)/(${OBJECT_ID})\\.(webp|jpg)$`
)

const EXTENSION_BY_TYPE: Record<ImageContentType, ImageExtension> = {
  "image/webp": "webp",
  "image/jpeg": "jpg",
}
const TYPE_BY_EXTENSION: Record<ImageExtension, ImageContentType> = {
  webp: "image/webp",
  jpg: "image/jpeg",
}

export type ParsedImage = {
  slot: ImageSlot
  ownerId: string
  objectId: string
  extension: ImageExtension
}

export function isImageContentType(value: string): value is ImageContentType {
  return (IMAGE_CONTENT_TYPES as readonly string[]).includes(value)
}

export function contentTypeForExtension(extension: ImageExtension) {
  return TYPE_BY_EXTENSION[extension]
}

/** Null unless the key is a final image key of a known slot. */
export function parseImageKey(key: string): ParsedImage | null {
  const match = KEY_PATTERN.exec(key)
  if (!match) return null
  const [, scope, ownerId, folder, objectId, extension] = match
  const slot = SLOT_NAMES.find(
    (name) => SLOTS[name].scope === scope && SLOTS[name].folder === folder
  )
  if (!slot || !ownerId || !objectId) return null
  if (extension !== "webp" && extension !== "jpg") return null
  return { slot, ownerId, objectId, extension }
}

export function buildImageKey(image: ParsedImage) {
  const { scope, folder } = SLOTS[image.slot]
  return `${scope}/${image.ownerId}/${folder}/${image.objectId}.${image.extension}`
}

export function buildImageUrl(image: ParsedImage) {
  return `${IMAGE_PATH_PREFIX}${buildImageKey(image)}`
}

/** Null for anything that is not an upload of ours (DiceBear, legacy https). */
export function parseImageUrl(
  value: string | null | undefined
): ParsedImage | null {
  if (!value?.startsWith(IMAGE_PATH_PREFIX)) return null
  return parseImageKey(value.slice(IMAGE_PATH_PREFIX.length))
}

export function tmpKeyFor(image: ParsedImage) {
  return `${TMP_PREFIX}${buildImageKey(image)}`
}

export function newTmpKey(input: {
  slot: ImageSlot
  ownerId: string
  contentType: ImageContentType
}) {
  return tmpKeyFor({
    slot: input.slot,
    ownerId: input.ownerId,
    objectId: crypto.randomUUID(),
    extension: EXTENSION_BY_TYPE[input.contentType],
  })
}

/** Null unless the key is a tmp key of exactly this slot and owner. */
export function parseTmpKey(
  key: string,
  slot: ImageSlot,
  ownerId: string
): ParsedImage | null {
  if (!key.startsWith(TMP_PREFIX)) return null
  const parsed = parseImageKey(key.slice(TMP_PREFIX.length))
  if (!parsed || parsed.slot !== slot || parsed.ownerId !== ownerId) {
    return null
  }
  return parsed
}

/** Everything a user owns (cleared on account deletion), final and tmp. */
export function userPrefixes(userId: string) {
  return [`users/${userId}/`, `${TMP_PREFIX}users/${userId}/`]
}

/** Everything a space owns (cleared on space deletion), final and tmp. */
export function spacePrefixes(spaceId: string) {
  return [`spaces/${spaceId}/`, `${TMP_PREFIX}spaces/${spaceId}/`]
}

/** The first bytes of a WebP ("RIFF"...."WEBP") or JPEG (FF D8 FF) file. */
export function hasImageSignature(
  bytes: Uint8Array,
  extension: ImageExtension
) {
  if (extension === "jpg") {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  }
  const text = (from: number, to: number) =>
    String.fromCharCode(...bytes.subarray(from, to))
  return bytes.length >= 12 && text(0, 4) === "RIFF" && text(8, 12) === "WEBP"
}
