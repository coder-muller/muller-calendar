import { useEffect, useRef, useState } from "react"
import { spaceLogoUrl } from "api/spaces-shared"

import type { ImageOps } from "@/lib/images/image-ops"
import { randomSpaceLogo } from "@/lib/spaces/logo"

/** A freed picture may still be fading out on screen. */
const RELEASE_DELAY_MS = 600

function free(url: string | undefined) {
  if (url) window.setTimeout(() => URL.revokeObjectURL(url), RELEASE_DELAY_MS)
}

/**
 * The logo of a space that does not exist yet: a drawn one (the default, sent
 * with the creation) or a cropped picture kept in memory, uploaded only once
 * the space exists. `ops` plugs into a quiet `ImageField`.
 */
export function useLocalLogo() {
  // Lazy: a plain call would draw a new random logo on every render.
  const [drawn, setDrawn] = useState(randomSpaceLogo)
  const [picked, setPicked] = useState<{ blob: Blob; url: string } | null>(null)
  const pickedRef = useRef(picked)

  useEffect(() => {
    pickedRef.current = picked
  })

  useEffect(
    () => () => {
      if (pickedRef.current) URL.revokeObjectURL(pickedRef.current.url)
    },
    []
  )

  const ops: ImageOps = {
    upload: (blob) => {
      free(pickedRef.current?.url)
      const url = URL.createObjectURL(blob)
      pickedRef.current = { blob, url }
      setPicked({ blob, url })
      return Promise.resolve({ image: url, previousKey: null })
    },
    // Drawing again goes back to a DiceBear logo and drops the picture.
    draw: (seed) => {
      free(pickedRef.current?.url)
      pickedRef.current = null
      setPicked(null)
      const next = spaceLogoUrl(seed)
      setDrawn(next)
      return Promise.resolve({ image: next, previousKey: null })
    },
  }

  return {
    /** What the field shows. */
    value: picked?.url ?? drawn,
    /** The DiceBear logo the space is created with, whatever is picked. */
    drawn,
    /** The cropped picture to upload after creation, if one was picked. */
    blob: picked?.blob ?? null,
    ops,
  }
}
