/**
 * One opaque id per tab. Mutations send it; the server echoes it in the
 * `change` frame so this tab skips the refetch it already did itself.
 */
export const realtimeOrigin = crypto.randomUUID()
