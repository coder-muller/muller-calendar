import { useLocalSearchParams } from "expo-router"
import { View } from "react-native"

import { Txt } from "@/components/txt"

export default function EventDetail() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return (
    <View style={{ flex: 1, padding: 20 }}>
      <Txt>{id}</Txt>
    </View>
  )
}
