import { CALENDAR_COLORS } from "api/calendar-shared"
import {
  DEFAULT_HOLIDAY_CATEGORIES,
  HOLIDAY_CATEGORIES,
  HOLIDAY_CATEGORY_INFO,
  HOLIDAYS_CALENDAR_NAME,
  type HolidayCategory,
} from "api/holidays"
import { router } from "expo-router"
import { Alert, ScrollView, StyleSheet, View } from "react-native"

import { ListRow, ListSection } from "@/components/grouped-list"
import { NativeSwitch } from "@/components/native-switch"
import { can } from "@/features/space-settings/access"
import {
  useHolidaySettings,
  useLeaveSpace,
  useUpdateEventPalette,
  useUpdateHolidaySettings,
} from "@/features/space-settings/api"
import {
  CalendarDot,
  InlineError,
  LoadState,
  screenStyles,
} from "@/features/space-settings/parts"
import { useCurrentSpace } from "@/features/spaces/api"
import { errorMessage } from "@/lib/api"

/**
 * The space's own settings: its name, what the owner is called, the event
 * colours and the Brazilian holidays. Everyone sees them; whoever may edit
 * the space changes them. Owner-only and leaving at the bottom.
 */
export default function SpaceSettings() {
  const current = useCurrentSpace()
  const palette = useUpdateEventPalette()
  const holidays = useHolidaySettings()
  const updateHolidays = useUpdateHolidaySettings()
  const leave = useLeaveSpace()

  const data = current.data
  if (!data) {
    return (
      <ScrollView contentInsetAdjustmentBehavior="automatic">
        <LoadState
          error={current.isError}
          message="Não foi possível carregar as configurações do espaço"
          onRetry={() => void current.refetch()}
        />
      </ScrollView>
    )
  }

  const { space, me } = data
  const canEdit = can(me, "organization", "update")
  const settings = holidays.data
  // Never send an empty list when switching on: fall back to the defaults.
  const kept: HolidayCategory[] =
    settings && settings.categories.length > 0
      ? settings.categories
      : [...DEFAULT_HOLIDAY_CATEGORIES]

  function toggleCategory(category: HolidayCategory) {
    if (!settings) return
    const on = settings.categories.includes(category)
    const next = HOLIDAY_CATEGORIES.filter((item) =>
      item === category ? !on : kept.includes(item)
    )
    if (next.length === 0) return
    updateHolidays.mutate({ enabled: true, categories: next })
  }

  function confirmLeave() {
    Alert.alert(
      `Sair de ${space.name}?`,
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
                  errorMessage(error, "Não foi possível sair. Tente novamente.")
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
      <ListSection
        title="Espaço"
        footer={
          canEdit
            ? "Como as pessoas encontram o espaço."
            : "Só quem pode editar o espaço muda o nome."
        }
      >
        <ListRow
          title="Nome"
          value={space.name}
          chevron={canEdit}
          onPress={
            canEdit
              ? () =>
                  router.push({
                    pathname: "/space/rename",
                    params: { field: "space" },
                  })
              : undefined
          }
        />
        {me.isOwner ? (
          <ListRow
            title="Nome do dono"
            value={space.ownerLabel}
            chevron
            accessibilityHint="Como a posição de quem é dono do espaço aparece para todos"
            onPress={() =>
              router.push({
                pathname: "/space/rename",
                params: { field: "owner-label" },
              })
            }
          />
        ) : null}
      </ListSection>

      <ListSection
        title="Aparência"
        footer={
          palette.error ? (
            <InlineError
              message={errorMessage(
                palette.error,
                "Não foi possível salvar as cores. Tente novamente."
              )}
            />
          ) : canEdit ? (
            "Cores mais intensas nos eventos, para distinguir os calendários de relance."
          ) : (
            "Cores mais intensas nos eventos, para distinguir os calendários de relance. Só quem pode editar o espaço muda isso."
          )
        }
      >
        <ListRow
          title="Cores vivas"
          trailing={
            <NativeSwitch
              value={space.eventPalette === "vivid"}
              label="Cores vivas"
              disabled={!canEdit}
              onValueChange={(next) => palette.mutate(next ? "vivid" : "soft")}
            />
          }
        />
        <View
          style={styles.swatches}
          accessible
          accessibilityLabel="Prévia das cores dos eventos"
        >
          {CALENDAR_COLORS.map((color) => (
            <CalendarDot key={color} color={color} size={20} />
          ))}
        </View>
      </ListSection>

      {settings ? (
        <ListSection
          title="Feriados"
          footer={
            updateHolidays.error ? (
              <InlineError
                message={errorMessage(
                  updateHolidays.error,
                  "Não foi possível salvar os feriados. Tente novamente."
                )}
              />
            ) : settings.enabled ? (
              "Deixe ao menos uma marcada. Para tirar todas, desligue o interruptor acima."
            ) : canEdit ? (
              "Um calendário compartilhado com todo o espaço. Cada pessoa ainda pode ocultá-lo."
            ) : (
              "Um calendário compartilhado com todo o espaço. Só quem pode editar o espaço liga ou desliga os feriados."
            )
          }
        >
          <ListRow
            title={HOLIDAYS_CALENDAR_NAME}
            trailing={
              <NativeSwitch
                value={settings.enabled}
                label={HOLIDAYS_CALENDAR_NAME}
                disabled={!canEdit}
                onValueChange={(next) =>
                  updateHolidays.mutate({ enabled: next, categories: kept })
                }
              />
            }
          />
          {settings.enabled
            ? HOLIDAY_CATEGORIES.map((category) => {
                const on = settings.categories.includes(category)
                const locked = on && settings.categories.length === 1
                return (
                  <ListRow
                    key={category}
                    title={HOLIDAY_CATEGORY_INFO[category].label}
                    subtitle={HOLIDAY_CATEGORY_INFO[category].description}
                    subtitleLines={4}
                    checked={on}
                    disabled={!canEdit}
                    onPress={
                      canEdit && !locked
                        ? () => toggleCategory(category)
                        : undefined
                    }
                  />
                )
              })
            : null}
        </ListSection>
      ) : (
        <ListSection title="Feriados">
          <ListRow
            title={
              holidays.isError
                ? "Não foi possível carregar os feriados."
                : "Carregando…"
            }
            pending={holidays.isPending}
            onPress={
              holidays.isError ? () => void holidays.refetch() : undefined
            }
            subtitle={
              holidays.isError ? "Toque para tentar de novo." : undefined
            }
          />
        </ListSection>
      )}

      {me.isOwner ? (
        <>
          <ListSection
            title="Propriedade"
            footer={`Passe o espaço para outro membro, que passa a ser ${space.ownerLabel.toLocaleLowerCase("pt-BR")}. Você escolhe se continua nele com acesso total ou se sai.`}
          >
            <ListRow
              icon="arrow.left.arrow.right"
              title="Transferir propriedade"
              chevron
              onPress={() => router.push("/space/transfer")}
            />
          </ListSection>
          <ListSection footer="Remove o espaço com os membros, os calendários e os convites. Não dá para desfazer.">
            <ListRow
              icon="trash"
              title="Excluir espaço"
              tone="destructive"
              chevron
              onPress={() => router.push("/space/delete-space")}
            />
          </ListSection>
        </>
      ) : (
        <ListSection footer="Você perde o acesso a este espaço. Para voltar, alguém precisa convidar você de novo.">
          <ListRow
            icon="rectangle.portrait.and.arrow.right"
            title="Sair do espaço"
            tone="destructive"
            pending={leave.isPending}
            onPress={confirmLeave}
          />
        </ListSection>
      )}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  swatches: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
})
