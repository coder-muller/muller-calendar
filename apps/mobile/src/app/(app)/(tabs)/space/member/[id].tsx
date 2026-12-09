import {
  managesCalendars,
  presetOf,
  type MemberAccess,
} from "api/spaces-shared"
import { router, Stack, useLocalSearchParams } from "expo-router"
import { Alert, ScrollView, StyleSheet, View } from "react-native"

import { ListRow, ListSection } from "@/components/grouped-list"
import { MenuPicker } from "@/components/menu-picker"
import { NativeSwitch } from "@/components/native-switch"
import { Txt } from "@/components/txt"
import {
  applyPreset,
  can,
  CALENDARS_LOCKED,
  changeBlocker,
  customDetail,
  holds,
  LEVEL_LABEL,
  levelOf,
  outranks,
  PERMISSION_GROUPS,
  PRESET_HINT,
  PRESET_LABEL,
  REASON_OUTRANKED,
  reachedCount,
  reachesAll,
  withAllCalendars,
  withCalendarLevel,
  withPermission,
  type AccessLevel,
  type CalendarRef,
  type Viewer,
} from "@/features/space-settings/access"
import {
  useLeaveSpace,
  useRemoveMember,
  useSpaceMembers,
  useUpdateMemberAccess,
  type SpaceMember,
} from "@/features/space-settings/api"
import { formatSince } from "@/features/space-settings/format"
import {
  CalendarDot,
  Initials,
  InlineError,
  LoadState,
  screenStyles,
} from "@/features/space-settings/parts"
import { useCurrentSpace } from "@/features/spaces/api"
import { errorMessage } from "@/lib/api"

const EMPTY_ACCESS: MemberAccess = {
  permissions: {},
  calendarAccess: { restricted: false, levels: {} },
}

/**
 * One person: what they may do in the space, edited in place (each change
 * saves at once) by whoever may change other people's access, within what
 * that viewer holds. Removing, transferring and leaving sit at the bottom.
 */
export default function MemberDetail() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const current = useCurrentSpace()
  const members = useSpaceMembers()
  const me = current.data?.me
  const data = members.data
  const member = data?.members.find((item) => item.id === id)

  if (!data || !me || !current.data) {
    return (
      <ScrollView contentInsetAdjustmentBehavior="automatic">
        <LoadState
          error={members.isError || current.isError}
          message="Não foi possível carregar esta pessoa"
          onRetry={() => {
            void members.refetch()
            void current.refetch()
          }}
        />
      </ScrollView>
    )
  }

  if (!member) {
    return (
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={screenStyles.content}
      >
        <Txt tone="muted" style={styles.center}>
          Esta pessoa não faz mais parte do espaço.
        </Txt>
      </ScrollView>
    )
  }

  return (
    <MemberBody
      member={member}
      calendars={data.calendars}
      ownerLabel={data.ownerLabel}
      spaceName={current.data.space.name}
      viewer={me}
    />
  )
}

function MemberBody({
  member,
  calendars,
  ownerLabel,
  spaceName,
  viewer,
}: {
  member: SpaceMember
  calendars: CalendarRef[]
  ownerLabel: string
  spaceName: string
  viewer: Viewer
}) {
  const access = useUpdateMemberAccess()
  const remove = useRemoveMember()
  const leave = useLeaveSpace()

  const value = member.access ?? EMPTY_ACCESS
  const isSelf = member.isMe
  const editable = can(viewer, "member", "update") && !isSelf && !member.isOwner
  const readOnly = !editable
  const preset = presetOf(value)
  const manages = managesCalendars(value.permissions)
  const allCalendars = reachesAll(value)

  const blockerFor = (next: MemberAccess) =>
    changeBlocker(viewer, calendars, value, next)
  const blockedBasic = blockerFor(applyPreset("basic")) !== null
  const blockedFull = blockerFor(applyPreset("full")) !== null
  const allBlocker = blockerFor(
    withAllCalendars(value, calendars, !allCalendars)
  )

  const canTransfer = viewer.isOwner && !member.isOwner && !isSelf
  const canRemove =
    can(viewer, "member", "delete") && !member.isOwner && !isSelf
  const removeBlocked =
    canRemove && member.access !== null && !outranks(viewer, member.access)
  const canLeave = isSelf && !member.isOwner

  const note = member.isOwner
    ? "Tem todas as permissões, sempre."
    : isSelf
      ? "Só quem gerencia membros pode mudar seu acesso."
      : readOnly
        ? "Você não pode mudar o acesso de outras pessoas."
        : null

  function change(next: MemberAccess) {
    void access.update(member.id, next)
  }

  function confirmRemove() {
    Alert.alert(
      `Remover ${member.name} do espaço?`,
      "Essa pessoa perde o acesso a este espaço na hora. Você pode convidá-la de novo depois.",
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Remover",
          style: "destructive",
          onPress: () =>
            remove.mutate(
              { memberId: member.id },
              {
                onSuccess: () => router.back(),
                onError: (error) =>
                  Alert.alert(
                    "Não foi possível remover",
                    errorMessage(
                      error,
                      `Não foi possível remover ${member.name}. Tente novamente.`
                    )
                  ),
              }
            ),
        },
      ]
    )
  }

  function confirmLeave() {
    Alert.alert(
      `Sair de ${spaceName}?`,
      "Você perde o acesso a este espaço. Para voltar, alguém precisa convidar você de novo.",
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Sair do espaço",
          style: "destructive",
          onPress: () =>
            leave.mutate(undefined, {
              onSuccess: () => router.dismissAll(),
              onError: (error) =>
                Alert.alert(
                  "Não foi possível sair",
                  errorMessage(
                    error,
                    "Não foi possível sair do espaço. Tente de novo."
                  )
                ),
            }),
        },
      ]
    )
  }

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={screenStyles.content}
    >
      <Stack.Screen options={{ title: member.name }} />
      <View style={styles.hero}>
        <Initials name={member.name} size={56} />
        <View style={styles.heroText}>
          <Txt variant="headline">{member.name}</Txt>
          <Txt variant="subhead" tone="muted" selectable>
            {member.email}
          </Txt>
          <Txt variant="footnote" tone="muted">
            {[
              member.isOwner ? ownerLabel : null,
              isSelf ? "Você" : null,
              `No espaço desde ${formatSince(member.createdAt)}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </Txt>
        </View>
      </View>

      {note ? (
        <Txt variant="subhead" tone="muted" style={styles.note}>
          {note}
        </Txt>
      ) : null}

      {member.isOwner ? null : (
        <>
          <ListSection
            title="Nível de acesso"
            footer={
              access.error ? (
                <InlineError message={access.error} />
              ) : editable ? (
                blockedBasic || blockedFull ? (
                  "Alguns níveis ficam indisponíveis porque você não tem todo o acesso. As mudanças são salvas na hora."
                ) : (
                  "As mudanças são salvas na hora."
                )
              ) : undefined
            }
          >
            <ListRow
              title={PRESET_LABEL.basic}
              subtitle={PRESET_HINT.basic}
              checked={preset === "basic"}
              disabled={readOnly || (blockedBasic && preset !== "basic")}
              onPress={
                readOnly || preset === "basic"
                  ? undefined
                  : () => change(applyPreset("basic"))
              }
            />
            <ListRow
              title={PRESET_LABEL.full}
              subtitle={PRESET_HINT.full}
              checked={preset === "full"}
              disabled={readOnly || (blockedFull && preset !== "full")}
              onPress={
                readOnly || preset === "full"
                  ? undefined
                  : () => change(applyPreset("full"))
              }
            />
            {preset === "custom" ? (
              <ListRow
                title={PRESET_LABEL.custom}
                subtitle={customDetail(value, calendars)}
                checked
              />
            ) : null}
          </ListSection>

          {PERMISSION_GROUPS.map((group) => (
            <ListSection key={group.id} title={group.label}>
              {group.items.map((item) => {
                const on = holds(value.permissions, item.key)
                const blocker = blockerFor(withPermission(value, item.key, !on))
                return (
                  <ListRow
                    key={item.key}
                    title={item.label}
                    subtitle={readOnly || !blocker ? item.description : blocker}
                    subtitleLines={3}
                    trailing={
                      <NativeSwitch
                        value={on}
                        label={item.label}
                        disabled={readOnly || blocker !== null}
                        onValueChange={(next) =>
                          change(withPermission(value, item.key, next))
                        }
                      />
                    }
                  />
                )
              })}
            </ListSection>
          ))}

          <ListSection
            title="Calendários"
            aside={
              calendars.length > 0 ? (
                <Txt variant="footnote" tone="muted" tabular>
                  {reachedCount(value, calendars)}/{calendars.length}
                </Txt>
              ) : null
            }
          >
            <ListRow
              title="Todos os calendários"
              subtitle={
                manages
                  ? CALENDARS_LOCKED
                  : !readOnly && allBlocker
                    ? allBlocker
                    : "Inclui os que forem criados depois."
              }
              subtitleLines={3}
              trailing={
                <NativeSwitch
                  value={allCalendars}
                  label="Todos os calendários"
                  disabled={readOnly || manages || allBlocker !== null}
                  onValueChange={(next) =>
                    change(withAllCalendars(value, calendars, next))
                  }
                />
              }
            />
            {allCalendars
              ? null
              : calendars.map((calendar) => (
                  <CalendarLevelRow
                    key={calendar.id}
                    calendar={calendar}
                    level={levelOf(value, calendar)}
                    readOnly={readOnly}
                    blocked={(level) =>
                      blockerFor(withCalendarLevel(value, calendar.id, level))
                    }
                    onChange={(level) =>
                      change(withCalendarLevel(value, calendar.id, level))
                    }
                  />
                ))}
          </ListSection>
        </>
      )}

      {canTransfer || canRemove || canLeave ? (
        <ListSection footer={removeBlocked ? REASON_OUTRANKED : undefined}>
          {canTransfer ? (
            <ListRow
              icon="arrow.left.arrow.right"
              title={`Tornar ${ownerLabel.toLocaleLowerCase("pt-BR")} do espaço`}
              chevron
              onPress={() =>
                router.push({
                  pathname: "/space/transfer",
                  params: { memberId: member.id },
                })
              }
            />
          ) : null}
          {canRemove ? (
            <ListRow
              icon="person.badge.minus"
              title="Remover do espaço"
              tone="destructive"
              disabled={removeBlocked}
              pending={remove.isPending}
              onPress={confirmRemove}
            />
          ) : null}
          {canLeave ? (
            <ListRow
              icon="rectangle.portrait.and.arrow.right"
              title="Sair do espaço"
              tone="destructive"
              pending={leave.isPending}
              onPress={confirmLeave}
            />
          ) : null}
        </ListSection>
      ) : null}
    </ScrollView>
  )
}

function CalendarLevelRow({
  calendar,
  level,
  readOnly,
  blocked,
  onChange,
}: {
  calendar: CalendarRef
  level: AccessLevel
  readOnly: boolean
  blocked: (level: AccessLevel) => string | null
  onChange: (level: AccessLevel) => void
}) {
  const levels: AccessLevel[] =
    calendar.kind === "holidays"
      ? ["read", "hidden"]
      : ["write", "read", "hidden"]
  // A level out of the viewer's reach is not offered (the current one stays).
  const allowed = levels.filter(
    (item) => item === level || blocked(item) === null
  )
  const locked = !readOnly && allowed.length < levels.length
  return (
    <ListRow
      leading={<CalendarDot color={calendar.color} />}
      title={calendar.name}
      subtitle={
        locked
          ? "Você não tem esse acesso a este calendário, então não pode mudá-lo."
          : undefined
      }
      subtitleLines={3}
      trailing={
        <MenuPicker
          label={`Acesso a ${calendar.name}`}
          value={level}
          disabled={readOnly || allowed.length < 2}
          options={allowed.map((item) => ({
            value: item,
            label: LEVEL_LABEL[item],
          }))}
          onChange={onChange}
        />
      }
    />
  )
}

const styles = StyleSheet.create({
  hero: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    paddingHorizontal: 4,
  },
  heroText: { flex: 1, gap: 2 },
  note: { paddingHorizontal: 16, marginTop: -12 },
  center: { textAlign: "center", paddingTop: 48 },
})
