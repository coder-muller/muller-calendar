import { useQuery } from "@tanstack/react-query"
import {
  fillTemplate,
  finalize,
  templateFieldNames,
  templateState,
  type EditorState,
} from "web/templates/fields"
import type { Template } from "web/templates/types"

import { useActiveSpaceId } from "@/features/spaces/api"
import { api, getBelievedSpaceId, SPACE_HEADER, unwrap } from "@/lib/api"
import { queryKeys } from "@/lib/query-keys"

export type { Template }

const NAMES = new Intl.Collator("pt-BR")

/** The space's templates, most used first (then most recent, then by name). */
export function useTemplates() {
  const spaceId = useActiveSpaceId()
  return useQuery({
    queryKey: queryKeys.templates(spaceId),
    queryFn: async ({ signal }): Promise<Template[]> => {
      if (spaceId === null || getBelievedSpaceId() !== spaceId) {
        throw new Error("SPACE_MISMATCH")
      }
      return (
        await unwrap(
          api.api.spaces.templates.$get(
            {},
            { headers: { [SPACE_HEADER]: spaceId }, init: { signal } }
          )
        )
      ).templates
    },
    select: (list) =>
      list.toSorted(
        (a, b) =>
          b.useCount - a.useCount ||
          (b.lastUsedAt ?? "").localeCompare(a.lastUsedAt ?? "") ||
          NAMES.compare(a.name, b.name)
      ),
    enabled: spaceId !== null,
  })
}

/** A template in use in the form: its fields and what they produce. */
export type AppliedTemplate = {
  template: Template
  state: EditorState
  fields: { name: string; list: boolean }[]
}

export function applyTemplate(template: Template): AppliedTemplate {
  const state = templateState(template)
  return {
    template,
    state,
    fields: templateFieldNames(template.title, template.description).map(
      (name) => ({ name, list: state.listNames.has(name) })
    ),
  }
}

/** The title and description the event gets from the values typed so far. */
export function renderTemplate(
  applied: AppliedTemplate,
  values: Readonly<Record<string, string>>
) {
  return finalize(fillTemplate(applied.state, values), applied.template.name)
}
