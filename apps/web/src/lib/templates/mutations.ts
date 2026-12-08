import { useMutation, useQueryClient } from "@tanstack/react-query"

import { api, isApiError, unwrap } from "@/lib/api"
import { spaceRequest } from "@/lib/calendar/queries"
import { queryKeys } from "@/lib/query-keys"
import { useActiveSpaceId } from "@/lib/spaces/use-active-space-id"
import type { Template, TemplateInput } from "@/lib/templates/types"

/** Fails with `TEMPLATE_NAME_TAKEN`, `TEMPLATE_LIMIT` or `TEMPLATE_CALENDAR_INVALID`. */
export function useCreateTemplate() {
  const queryClient = useQueryClient()
  const spaceId = useActiveSpaceId()

  return useMutation({
    mutationFn: async (input: TemplateInput) =>
      (
        await unwrap(
          api.api.spaces.templates.$post({ json: input }, spaceRequest(spaceId))
        )
      ).template,
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.templates(spaceId) }),
  })
}

/**
 * Optimistic: the list shows the edit at once and a failure puts this
 * template back as it was (only it, so a later edit of another is kept).
 * Fails with `TEMPLATE_NAME_TAKEN` or `TEMPLATE_CALENDAR_INVALID`.
 */
export function useUpdateTemplate() {
  const queryClient = useQueryClient()
  const spaceId = useActiveSpaceId()
  const key = queryKeys.templates(spaceId)

  function replace(template: Template) {
    queryClient.setQueryData<Template[]>(key, (templates) =>
      templates?.map((item) => (item.id === template.id ? template : item))
    )
  }

  return useMutation({
    scope: { id: `templates:${spaceId}` },
    mutationFn: async (input: { id: string } & Partial<TemplateInput>) => {
      const { id, ...json } = input
      return (
        await unwrap(
          api.api.spaces.templates[":templateId"].$patch(
            { param: { templateId: id }, json },
            spaceRequest(spaceId)
          )
        )
      ).template
    },
    onMutate: async ({ id, ...patch }) => {
      await queryClient.cancelQueries({ queryKey: key })
      const previous = queryClient
        .getQueryData<Template[]>(key)
        ?.find((item) => item.id === id)
      if (previous) {
        const next = { ...previous }
        for (const [field, value] of Object.entries(patch)) {
          if (value !== undefined) Object.assign(next, { [field]: value })
        }
        replace(next)
      }
      return { previous }
    },
    onError: (_error, _input, context) => {
      if (context?.previous) replace(context.previous)
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  })
}

/**
 * Optimistic: the template leaves the list at once and returns on failure.
 * A 404 means it is already gone, which is what was asked: no rollback.
 */
export function useDeleteTemplate() {
  const queryClient = useQueryClient()
  const spaceId = useActiveSpaceId()
  const key = queryKeys.templates(spaceId)

  return useMutation({
    scope: { id: `templates:${spaceId}` },
    mutationFn: async (input: { id: string }) => {
      try {
        return await unwrap(
          api.api.spaces.templates[":templateId"].$delete(
            { param: { templateId: input.id } },
            spaceRequest(spaceId)
          )
        )
      } catch (error) {
        if (isApiError(error) && error.code === "NOT_FOUND") return null
        throw error
      }
    },
    onMutate: async ({ id }) => {
      await queryClient.cancelQueries({ queryKey: key })
      const list = queryClient.getQueryData<Template[]>(key)
      const index = list?.findIndex((item) => item.id === id) ?? -1
      const removed = index >= 0 ? list?.[index] : undefined
      queryClient.setQueryData<Template[]>(key, (templates) =>
        templates?.filter((item) => item.id !== id)
      )
      return { removed, index }
    },
    onError: (_error, _input, context) => {
      const { removed, index } = context ?? {}
      if (!removed || index === undefined) return
      queryClient.setQueryData<Template[]>(key, (templates) => {
        if (!templates || templates.some((item) => item.id === removed.id)) {
          return templates
        }
        return templates.toSpliced(index, 0, removed)
      })
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  })
}
