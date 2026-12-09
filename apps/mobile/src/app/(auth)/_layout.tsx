import { Stack } from "expo-router"

/** Signed-out screens: plain pushes, no headers (each screen draws its own). */
export default function AuthLayout() {
  return <Stack screenOptions={{ headerShown: false }} />
}
