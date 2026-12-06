import { createFileRoute, notFound } from "@tanstack/react-router"

import {
  ImageEditorPlayground,
  VARIANTS,
  type VariantId,
} from "@/components/images/prototypes/harness"

type Search = { v: VariantId; fail?: true; phone?: true }

function isVariantId(value: unknown): value is VariantId {
  return VARIANTS.some((variant) => variant.id === value)
}

/**
 * Dev-only playground for the photo and logo editor directions, at
 * `/dev/image-editor?v=a|b|c`. Public on purpose (no sign-in needed), and
 * a 404 outside `vite dev`, so it never answers in production.
 */
export const Route = createFileRoute("/dev/image-editor")({
  beforeLoad: () => {
    if (!import.meta.env.DEV) throw notFound()
  },
  validateSearch: (search: Record<string, unknown>): Search => ({
    v: isVariantId(search.v) ? search.v : "a",
    ...(search.fail === true || search.fail === "true" ? { fail: true } : {}),
    ...(search.phone === true || search.phone === "true"
      ? { phone: true }
      : {}),
  }),
  component: PlaygroundRoute,
})

function PlaygroundRoute() {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()

  return (
    <ImageEditorPlayground
      variant={search.v}
      fail={search.fail === true}
      phone={search.phone === true}
      onChange={(next) =>
        void navigate({
          search: (previous) => {
            const merged = { ...previous, ...next }
            return {
              v: merged.v,
              ...(merged.fail ? { fail: true as const } : {}),
              ...(merged.phone ? { phone: true as const } : {}),
            }
          },
          replace: true,
        })
      }
    />
  )
}
