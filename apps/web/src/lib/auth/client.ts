import { passkeyClient } from "@better-auth/passkey/client"
import { ac, owner } from "api/spaces-shared"
import { emailOTPClient, organizationClient } from "better-auth/client/plugins"
import { createAuthClient } from "better-auth/react"

/**
 * Same origin as the app: Vite proxies `/api` to the API, so no baseURL.
 *
 * The organization plugin mirrors the server's setup (same access control,
 * dynamic roles, the `label` field on roles), so its calls and inferred types
 * match what the API accepts. Only `owner` is static; every other role is
 * read from the database by the server.
 */
export const authClient = createAuthClient({
  plugins: [
    emailOTPClient(),
    passkeyClient(),
    organizationClient({
      ac,
      roles: { owner },
      dynamicAccessControl: { enabled: true },
      schema: {
        organizationRole: {
          additionalFields: { label: { type: "string" } },
        },
      },
    }),
  ],
})
