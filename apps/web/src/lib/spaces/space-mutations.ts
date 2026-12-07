import { randomLogoSeed } from "api/spaces-shared"
import { useMutation, useQueryClient } from "@tanstack/react-query"

import { api, unwrap, unwrapAuth } from "@/lib/api"
import { authClient } from "@/lib/auth/client"
import { queryKeys } from "@/lib/query-keys"
import type { ImageOps } from "@/lib/images/image-ops"
import type { ImageChange } from "@/lib/images/upload-image"
import {
  drawLogo,
  removeLogo,
  restoreLogo,
  uploadFirstLogo,
  uploadLogo,
} from "@/lib/spaces/logo-api"
import { useRefreshSpaces } from "@/lib/spaces/refresh"
import { getBelievedSpaceId } from "@/lib/spaces/space-header"
import type { ConfirmationProof, TransferAfter } from "@/lib/spaces/types"

/**
 * better-auth requires a slug; the server only fills it in when absent, so we
 * send a readable, unique one and the user never sees it.
 */
export function makeSlug(name: string) {
  const base = name
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)

  // Not `crypto.randomUUID()`: it is undefined on plain http (insecure contexts).
  return `${base || "espaco"}-${randomLogoSeed()}`
}

/**
 * Makes `nextSpaceId` the active space, or none. The server already moved
 * the session when it could; this makes the result certain.
 */
async function activate(nextSpaceId: string | null) {
  await unwrapAuth(
    authClient.organization.setActive({ organizationId: nextSpaceId })
  )
}

/**
 * Creates a space; it becomes the active one at once. The space is born with
 * the drawn `logo`; a picture the person picked (`logoBlob`) is sent right
 * after, and if that fails the space simply keeps the drawn one (`logoSent`
 * says so, the caller tells the person).
 */
export function useCreateSpace() {
  const refresh = useRefreshSpaces()

  return useMutation({
    mutationFn: async (input: {
      name: string
      logo?: string | null
      logoBlob?: Blob | null
    }) => {
      const space = await unwrapAuth(
        authClient.organization.create({
          name: input.name,
          slug: makeSlug(input.name),
          ...(input.logo ? { logo: input.logo } : {}),
        })
      )
      if (!input.logoBlob) return { space, logoSent: true }

      let logoSent = false
      try {
        await activate(space.id)
        logoSent = await uploadFirstLogo(input.logoBlob, space.id)
      } catch {
        // The space exists; it keeps its drawn logo.
      }
      return { space, logoSent }
    },
    onSuccess: () => refresh(),
  })
}

/** Name of the active space (needs `organization.update`). */
export function useUpdateSpace() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (input: { name: string }) =>
      unwrapAuth(authClient.organization.update({ data: input })),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.spaceScope }),
        queryClient.invalidateQueries({ queryKey: queryKeys.mySpaces }),
      ]),
  })
}

/**
 * Renames the owner's position (owner only). It shows in the members list,
 * the switcher and the invitations, so the whole space scope refreshes.
 */
export function useRenameOwnerLabel() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (input: { label: string }) =>
      (await unwrap(api.api.spaces["owner-label"].$patch({ json: input })))
        .ownerLabel,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.spaceScope }),
  })
}

/**
 * Read when a call starts and sent with it: a space switched mid-upload must
 * not receive the logo. The editor refuses undo/retry across spaces.
 */
const spaceOf = () => getBelievedSpaceId() ?? undefined

/**
 * The active space's logo calls (need `organization.update`); each resolves
 * once the app shows the change, in the switcher and the lists too.
 */
export function useLogoOps(): ImageOps {
  const queryClient = useQueryClient()

  async function settled(change: Promise<ImageChange>) {
    const result = await change
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.spaceScope }),
      queryClient.invalidateQueries({ queryKey: queryKeys.mySpaces }),
      queryClient.invalidateQueries({ queryKey: queryKeys.ownedSpaces }),
    ])
    return result
  }

  return {
    scope: getBelievedSpaceId,
    upload: (blob, options) =>
      settled(uploadLogo(blob, { ...options, spaceId: spaceOf() })),
    remove: () => settled(removeLogo(spaceOf())),
    draw: (seed) => settled(drawLogo(seed, spaceOf())),
    restore: (target) => settled(restoreLogo(target, spaceOf())),
  }
}

/** Switches the active space. Callers navigate afterwards (usually to /app). */
export function useSetActiveSpace() {
  const refresh = useRefreshSpaces()

  return useMutation({
    mutationFn: (input: { spaceId: string }) => activate(input.spaceId),
    onSuccess: () => refresh(),
  })
}

/**
 * Accepts an invitation from the inbox or the invite page. The server only
 * activates the new space when I had none, so use `useSetActiveSpace` for
 * "Abrir espaço". A caller that activates the space right after passes
 * `refresh: false`, so the guards and queries refresh once (in the
 * activation) instead of twice.
 */
export function useAcceptInvitation({
  refresh: refreshAfter = true,
}: { refresh?: boolean } = {}) {
  const refresh = useRefreshSpaces()

  return useMutation({
    mutationFn: (input: { invitationId: string }) =>
      unwrapAuth(
        authClient.organization.acceptInvitation({
          invitationId: input.invitationId,
        })
      ),
    onSuccess: () => (refreshAfter ? refresh() : undefined),
  })
}

export function useRejectInvitation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (input: { invitationId: string }) =>
      unwrapAuth(
        authClient.organization.rejectInvitation({
          invitationId: input.invitationId,
        })
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.myInvitations }),
  })
}

/**
 * Leaves the active space (not allowed for its owner, who must transfer it).
 * The server repairs the active space for every session and says which one
 * is next; activating it here makes the result certain.
 */
export function useLeaveSpace() {
  const refresh = useRefreshSpaces()

  return useMutation({
    mutationFn: async () => {
      const result = await unwrap(api.api.spaces.leave.$post())
      // Left on the server: refresh even if activating the next space fails.
      // With none left, the guards go to onboarding.
      try {
        await activate(result.nextSpaceId)
      } finally {
        await refresh()
      }
      return result
    },
  })
}

/** Deletes the active space (owner only), after the e-mailed code or a passkey. */
export function useDeleteSpace() {
  const refresh = useRefreshSpaces()

  return useMutation({
    mutationFn: async (input: { confirmName: string } & ConfirmationProof) => {
      const result = await unwrap(
        api.api.spaces.current.$delete({ json: input })
      )
      // The space is gone on the server: refresh even if activating the next
      // one fails, or the screen would keep showing a deleted space.
      try {
        await activate(result.nextSpaceId)
      } finally {
        await refresh()
      }
      return result
    },
  })
}

/**
 * Hands the active space to another member, after the e-mailed code or a passkey. `after`
 * says what happens to me: stay with full access, or leave.
 */
export function useTransferOwnership() {
  const refresh = useRefreshSpaces()

  return useMutation({
    mutationFn: async (
      input: {
        memberId: string
        after: TransferAfter
      } & ConfirmationProof
    ) => {
      const result = await unwrap(
        api.api.spaces["transfer-ownership"].$post({ json: input })
      )
      // The transfer is done on the server: refresh whatever happens next.
      try {
        // Left: the active space is gone from my list, move to the next one.
        if (result.left) await activate(result.nextSpaceId)
      } finally {
        await refresh()
      }
      return result
    },
  })
}
