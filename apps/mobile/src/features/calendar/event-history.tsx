import { useQuery } from "@tanstack/react-query"
import { useState } from "react"
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native"
import { parseActivity, type ActivityEntry } from "web/calendar/activity"
import {
  actorLabel,
  describeEntry,
  describeScope,
  formatRelative,
  groupByDay,
} from "web/calendar/activity-copy"

import { Txt } from "@/components/txt"
import { useActiveSpaceId } from "@/features/spaces/api"
import { api, getBelievedSpaceId, SPACE_HEADER, unwrap } from "@/lib/api"
import { authClient } from "@/lib/auth"
import { queryKeys } from "@/lib/query-keys"
import { useNow } from "@/lib/use-now"
import { fonts, radius } from "@/theme/tokens"
import { useTheme } from "@/theme/use-theme"

/** Entries shown before "Ver tudo": the recent past is what people look for. */
const FIRST = 4

function useEventActivity(eventId: string) {
  const spaceId = useActiveSpaceId()
  return useQuery({
    queryKey: queryKeys.eventActivity(spaceId, eventId),
    queryFn: async ({ signal }): Promise<ActivityEntry[]> => {
      if (spaceId === null || getBelievedSpaceId() !== spaceId) {
        throw new Error("SPACE_MISMATCH")
      }
      return parseActivity(
        await unwrap(
          api.api.spaces.events[":id"].activity.$get(
            { param: { id: eventId } },
            { headers: { [SPACE_HEADER]: spaceId }, init: { signal } }
          )
        )
      )
    },
    enabled: spaceId !== null,
    staleTime: 30_000,
  })
}

/**
 * Who did what to the event (or its series), newest first, grouped by day,
 * in the web's words. The first few show at once; the rest open in place
 * (no animation: it is a list that simply gets longer).
 */
export function EventHistory({ eventId }: { eventId: string }) {
  const { colors } = useTheme()
  const now = useNow()
  const viewerId = authClient.useSession().data?.user.id ?? null
  const activity = useEventActivity(eventId)
  const [all, setAll] = useState(false)

  if (activity.isPending) {
    return <ActivityIndicator style={styles.loading} />
  }
  const entries = activity.data ?? []
  if (entries.length === 0) return null

  const shown = all ? entries : entries.slice(0, FIRST)
  const groups = groupByDay(shown, now)

  return (
    <View style={styles.wrap}>
      <Txt variant="footnote" tone="muted" accessibilityRole="header">
        Histórico
      </Txt>
      <View style={[styles.card, { borderColor: colors.border }]}>
        {groups.map((group, groupIndex) => (
          <View key={group.key} style={styles.group}>
            <Txt
              variant="caption"
              tone="muted"
              style={groupIndex > 0 ? styles.groupGap : null}
            >
              {group.label.toLocaleUpperCase("pt-BR")}
            </Txt>
            {group.entries.map((entry) => {
              const scope = describeScope(entry, now)
              return (
                <View key={entry.id} style={styles.entry}>
                  <View
                    style={[styles.dot, { backgroundColor: colors.ring }]}
                  />
                  <View style={styles.flex}>
                    <Txt variant="subhead">
                      <Txt variant="subhead" style={styles.actor}>
                        {actorLabel(entry.actor, viewerId)}
                      </Txt>{" "}
                      {describeEntry(entry, now)}
                    </Txt>
                    <Txt variant="footnote" tone="muted">
                      {formatRelative(new Date(entry.at), now)}
                      {scope ? ` · ${scope}` : ""}
                    </Txt>
                  </View>
                </View>
              )
            })}
          </View>
        ))}
        {entries.length > FIRST && !all ? (
          <Pressable
            onPress={() => setAll(true)}
            accessibilityRole="button"
            hitSlop={8}
            style={styles.more}
          >
            <Txt variant="subhead" style={styles.moreText}>
              Ver tudo ({entries.length})
            </Txt>
          </Pressable>
        ) : null}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  loading: { alignSelf: "flex-start" },
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.xl,
    borderCurve: "continuous",
    padding: 14,
    gap: 10,
  },
  group: { gap: 10 },
  groupGap: { marginTop: 6 },
  entry: { flexDirection: "row", gap: 10 },
  dot: { width: 6, height: 6, borderRadius: 3, marginTop: 7 },
  flex: { flex: 1, gap: 1 },
  actor: { fontFamily: fonts.sansMedium },
  more: { paddingTop: 2 },
  moreText: { textDecorationLine: "underline" },
})
