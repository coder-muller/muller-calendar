import { useEffect, useState } from "react"

import { getSession } from "@/lib/auth/session"

/**
 * Whether a session exists, without holding the page back: false until the
 * (cached, shared) session request answers. For links that go one place or
 * another, never for guarding anything.
 */
export function useSignedIn() {
  const [signedIn, setSignedIn] = useState(false)

  useEffect(() => {
    let active = true

    void getSession().then((session) => {
      if (active) setSignedIn(session !== null)
    })

    return () => {
      active = false
    }
  }, [])

  return signedIn
}
