import { Stack } from "expo-router"

import { useTheme } from "@/theme/use-theme"

/** Small editors: a sheet that fits what it holds, with a grabber. */
const FORM_SHEET = {
  presentation: "formSheet",
  sheetAllowedDetents: "fitToContents",
  sheetGrabberVisible: true,
  sheetCornerRadius: 24,
  headerShown: false,
} as const

/** Longer forms: a tall sheet that still shows it sits over the list. */
const TALL_SHEET = {
  ...FORM_SHEET,
  sheetAllowedDetents: [0.92] as number[],
}

/**
 * The space tab: a grouped list like iOS Settings, detail screens pushed on
 * the native stack, small editors as form sheets.
 */
export default function SpaceLayout() {
  const { colors } = useTheme()
  return (
    <Stack
      screenOptions={{
        headerTintColor: colors.foreground,
        headerShadowVisible: false,
        headerBackButtonDisplayMode: "minimal",
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen
        name="index"
        options={{ title: "Espaço", headerLargeTitle: true }}
      />
      <Stack.Screen name="members" options={{ title: "Membros" }} />
      <Stack.Screen name="member/[id]" options={{ title: "Acesso" }} />
      <Stack.Screen name="calendars" options={{ title: "Calendários" }} />
      <Stack.Screen name="settings" options={{ title: "Ajustes do espaço" }} />
      <Stack.Screen name="account" options={{ title: "Conta" }} />
      <Stack.Screen name="transfer" options={{ title: "Transferir espaço" }} />
      <Stack.Screen name="delete-space" options={{ title: "Excluir espaço" }} />
      <Stack.Screen
        name="delete-account"
        options={{ title: "Excluir conta" }}
      />
      <Stack.Screen name="invite" options={TALL_SHEET} />
      <Stack.Screen name="calendar-form" options={TALL_SHEET} />
      <Stack.Screen name="change-password" options={TALL_SHEET} />
      <Stack.Screen name="rename" options={FORM_SHEET} />
      <Stack.Screen name="new-space" options={FORM_SHEET} />
    </Stack>
  )
}
