import { passkeyClient } from "@better-auth/passkey/client"
import { ac, owner } from "api/spaces-shared"
import {
  emailOTPClient,
  inferAdditionalFields,
  organizationClient,
} from "better-auth/client/plugins"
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
    /**
     * Types only: the admin plugin's `role` on the user, read to open /admin.
     * Its client is left out on purpose, since every /admin/* route of
     * better-auth is closed (the area talks to /api/admin/*).
     */
    inferAdditionalFields({
      user: { role: { type: "string", required: false, input: false } },
    }),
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
