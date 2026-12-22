import { NativeTabs } from "expo-router/native-tabs"
import { DynamicColorIOS } from "react-native"

import { palettes } from "@/theme/tokens"

/** Ink, never an accent: the selected tab is the foreground colour. */
const INK = DynamicColorIOS({
  light: palettes.light.foreground,
  dark: palettes.dark.foreground,
})

/**
 * The system tab bar (Liquid Glass on iOS 26, the classic bar on 18).
 * Tabs are peers: switching never animates.
 */
export default function TabsLayout() {
  return (
    <NativeTabs
      tintColor={INK}
      labelStyle={{ color: INK }}
      disableTransparentOnScrollEdge
    >
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Calendário</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: "calendar", selected: "calendar" }}
        />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="search" role="search">
        <NativeTabs.Trigger.Label>Buscar</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="magnifyingglass" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="space">
        <NativeTabs.Trigger.Label>Espaço</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: "person.2", selected: "person.2.fill" }}
        />
      </NativeTabs.Trigger>
    </NativeTabs>
  )
}
