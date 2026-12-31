import { organizations, users } from "../db/schema"
import { IMAGE_PATH_PREFIX } from "./shared"

/** Every column that points at an image, as `before` plus its key. */
export const IMAGE_COLUMNS = [
  {
    label: "foto da pessoa",
    id: users.id,
    value: users.image,
    before: IMAGE_PATH_PREFIX,
  },
  {
    label: "logo do espaço",
    id: organizations.id,
    value: organizations.logo,
    before: IMAGE_PATH_PREFIX,
  },
]
