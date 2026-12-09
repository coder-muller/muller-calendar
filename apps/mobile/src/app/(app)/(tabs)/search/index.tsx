import { Stack } from "expo-router"
import { View } from "react-native"

import { Txt } from "@/components/txt"

export default function Search() {
  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ title: "Buscar", headerLargeTitle: true }} />
      <Txt tone="muted">Em breve</Txt>
    </View>
  )
}
