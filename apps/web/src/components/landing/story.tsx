/*
 * The page's one thread: a single event the visitor follows from the hero
 * down through every demo. It starts as the sample hearing; creating or
 * opening another event in the hero hands the thread to that one, so the
 * access, search, history and export demos all talk about it.
 *
 * Everything lives in memory and resets on reload.
 */
import { createContext, use, useMemo, useReducer, type ReactNode } from "react"

import { EVENTS, STORY_ID, type SampleEvent } from "./sample-week"

type State = {
  events: readonly SampleEvent[]
  storyId: string
  /** Ids the visitor created: the history credits them to "Você". */
  created: readonly string[]
  /** "Cores vivas" from the features list, applied to every demo. */
  vivid: boolean
  /** The week no longer matches the sample (shows "Restaurar"). */
  dirty: boolean
}

type Action =
  | { type: "create"; event: SampleEvent }
  | { type: "update"; id: string; patch: Partial<Omit<SampleEvent, "id">> }
  | { type: "remove"; id: string }
  | { type: "follow"; id: string }
  | { type: "vivid"; on: boolean }
  | { type: "reset" }

const INITIAL: State = {
  events: EVENTS,
  storyId: STORY_ID,
  created: [],
  vivid: false,
  dirty: false,
}

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "create":
      return {
        ...state,
        events: [...state.events, action.event],
        storyId: action.event.id,
        created: [...state.created, action.event.id],
        dirty: true,
      }
    case "update":
      return {
        ...state,
        events: state.events.map((event) =>
          event.id === action.id ? { ...event, ...action.patch } : event
        ),
        dirty: true,
      }
    case "remove": {
      const events = state.events.filter((event) => event.id !== action.id)
      // The thread never dangles: it falls back to the sample hearing, or to
      // whatever is left if that one was deleted too.
      const storyId =
        state.storyId !== action.id
          ? state.storyId
          : ((events.find((event) => event.id === STORY_ID) ?? events[0])?.id ??
            "")
      return { ...state, events, storyId, dirty: true }
    }
    case "follow":
      return { ...state, storyId: action.id }
    case "vivid":
      return { ...state, vivid: action.on }
    case "reset":
      return { ...INITIAL, vivid: state.vivid }
    default:
      return state
  }
}

type Story = State & {
  story: SampleEvent | null
  create: (event: SampleEvent) => void
  update: (id: string, patch: Partial<Omit<SampleEvent, "id">>) => void
  remove: (id: string) => void
  follow: (id: string) => void
  setVivid: (on: boolean) => void
  reset: () => void
}

const StoryContext = createContext<Story | null>(null)

export function StoryProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, INITIAL)

  const value = useMemo<Story>(
    () => ({
      ...state,
      story: state.events.find((event) => event.id === state.storyId) ?? null,
      create: (event) => dispatch({ type: "create", event }),
      update: (id, patch) => dispatch({ type: "update", id, patch }),
      remove: (id) => dispatch({ type: "remove", id }),
      follow: (id) => dispatch({ type: "follow", id }),
      setVivid: (on) => dispatch({ type: "vivid", on }),
      reset: () => dispatch({ type: "reset" }),
    }),
    [state]
  )

  return <StoryContext value={value}>{children}</StoryContext>
}

export function useStory(): Story {
  const story = use(StoryContext)
  if (!story) throw new Error("useStory needs a StoryProvider")
  return story
}
