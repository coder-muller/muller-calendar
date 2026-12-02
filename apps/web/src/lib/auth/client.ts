import { emailOTPClient } from "better-auth/client/plugins"
import { createAuthClient } from "better-auth/react"

/** Same origin as the app: Vite proxies `/api` to the API, so no baseURL. */
export const authClient = createAuthClient({
  plugins: [emailOTPClient()],
})
