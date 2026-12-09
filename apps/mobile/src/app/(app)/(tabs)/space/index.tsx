import { Stack } from "expo-router"
import { ScrollView } from "react-native"

import { Button } from "@/components/button"
import { signOut } from "@/features/auth/finish"

export default function Space() {
  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: 20 }}
    >
      <Stack.Screen options={{ title: "Espaço", headerLargeTitle: true }} />
      <Button variant="secondary" onPress={() => void signOut()}>
        Sair da conta
      </Button>
    </ScrollView>
  )
}
