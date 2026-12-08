import { useCallback, useRef, type BaseSyntheticEvent } from "react"
import type {
  FieldValues,
  Resolver,
  SubmitHandler,
  UseFormReturn,
} from "react-hook-form"

import { NETWORK_ERROR } from "@/lib/auth/error-messages"

const loadResolvers = () =>
  import("@/lib/auth/credential-resolvers").then(
    (module) => module.credentialResolvers
  )

type Resolvers = Awaited<ReturnType<typeof loadResolvers>>

/** The resolvers could not be fetched (offline): the submit never validated. */
class ResolversUnavailableError extends Error {
  constructor(options: ErrorOptions) {
    super("The form resolvers could not be loaded", options)
    this.name = "ResolversUnavailableError"
  }
}

let loading: Promise<Resolvers> | undefined
let loaded = false

function load(): Promise<Resolvers> {
  loading ??= loadResolvers().then(
    (resolvers) => {
      loaded = true
      return resolvers
    },
    (cause: unknown) => {
      // A failed load (offline) must be retried by the next submit.
      loading = undefined
      throw new ResolversUnavailableError({ cause })
    }
  )
  return loading
}

/** Starts loading zod and the schemas, so the first submit does not wait. */
export function preloadCredentialResolvers(): void {
  void load().catch(() => undefined)
}

/**
 * A form resolver that fetches zod on first use. Once the code is here it
 * validates exactly as `zodResolver` does; a submit made before that waits
 * for it (the form is already "submitting", so its button shows the spinner).
 * Pick the resolver with `(r) => r.emailStep`.
 */
export function lazyResolver<Values extends FieldValues, Context, Transformed>(
  pick: (resolvers: Resolvers) => Resolver<Values, Context, Transformed>
): Resolver<Values, Context, Transformed> {
  return async (values, context, options) => {
    const resolvers = await load()
    return pick(resolvers)(values, context, options)
  }
}

/**
 * `form.handleSubmit(onValid)` for a form that uses `lazyResolver`. Behaves
 * the same once the resolvers are here. Before that it also (a) ignores a
 * second submit instead of queueing it, and (b) turns a failed load into the
 * form's root network error, so the form stays usable and the next submit
 * tries the load again.
 */
export function useLazySubmit<
  Values extends FieldValues,
  Context,
  Transformed extends FieldValues,
>(
  form: UseFormReturn<Values, Context, Transformed>,
  onValid: SubmitHandler<Transformed>
) {
  const waiting = useRef(false)

  return useCallback(
    async (event?: BaseSyntheticEvent) => {
      const run = form.handleSubmit(onValid)
      if (loaded) return run(event)

      if (waiting.current) {
        event?.preventDefault()
        return undefined
      }
      waiting.current = true
      // Open again as soon as the load ends, not when the whole submit does.
      void load()
        .catch(() => undefined)
        .finally(() => {
          waiting.current = false
        })

      try {
        return await run(event)
      } catch (error) {
        if (!(error instanceof ResolversUnavailableError)) throw error
        form.setError("root", { message: NETWORK_ERROR })
        return undefined
      }
    },
    [form, onValid]
  )
}
