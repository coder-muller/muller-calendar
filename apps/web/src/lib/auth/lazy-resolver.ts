import type { FieldValues, Resolver } from "react-hook-form"

const loadResolvers = () =>
  import("@/lib/auth/credential-resolvers").then(
    (module) => module.credentialResolvers
  )

type Resolvers = Awaited<ReturnType<typeof loadResolvers>>

let loading: Promise<Resolvers> | undefined

function load(): Promise<Resolvers> {
  loading ??= loadResolvers()
  // A failed load (offline) must be retried by the next validation.
  loading.catch(() => {
    loading = undefined
  })
  return loading
}

/** Starts loading zod and the schemas, so the first submit does not wait. */
export function preloadCredentialResolvers(): void {
  void load().catch(() => undefined)
}

/**
 * A form resolver that fetches zod on first use. Validation was already
 * async, so messages and timing are the same; a submit made before the code
 * arrived simply waits for it. Pick the resolver with `(r) => r.emailStep`.
 */
export function lazyResolver<Values extends FieldValues, Context, Transformed>(
  pick: (resolvers: Resolvers) => Resolver<Values, Context, Transformed>
): Resolver<Values, Context, Transformed> {
  return async (values, context, options) => {
    const resolvers = await load()
    return pick(resolvers)(values, context, options)
  }
}
