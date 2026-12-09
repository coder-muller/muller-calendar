import "@/lib/polyfills"

import { QueryClientProvider } from "@tanstack/react-query"
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router"
import * as SplashScreen from "expo-splash-screen"
import { useEffect } from "react"
import { LogBox, StyleSheet } from "react-native"
import { GestureHandlerRootView } from "react-native-gesture-handler"
import { KeyboardProvider } from "react-native-keyboard-controller"

import { authClient } from "@/lib/auth"
import { queryClient, wireQueryLifecycle } from "@/lib/query"
import { useTheme } from "@/theme/use-theme"

// A benign react-native-screens notice for content inside a formSheet; its
// dev banner would otherwise sit exactly where the toasts appear.
LogBox.ignoreLogs(["Failed to find parent screen controller"])

void SplashScreen.preventAutoHideAsync()
wireQueryLifecycle()

/**
 * The session decides which half of the app exists: signed in, the calendar;
 * signed out, the sign-in screens. The session is read from the Keychain
 * cache first, so a signed-in launch never flashes the sign-in screen, and
 * the splash stays up until that answer is in.
 */
export default function RootLayout() {
  const { scheme, colors } = useTheme()
  const { data: session, isPending } = authClient.useSession()
  const signedIn = Boolean(session)

  useEffect(() => {
    if (!isPending) void SplashScreen.hideAsync()
  }, [isPending])

  const base = scheme === "dark" ? DarkTheme : DefaultTheme
  return (
    <GestureHandlerRootView style={styles.root}>
      <KeyboardProvider>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider
            value={{
              ...base,
              colors: {
                ...base.colors,
                background: colors.background,
                card: colors.card,
                text: colors.foreground,
                border: colors.border,
                primary: colors.primary,
              },
            }}
          >
            {isPending ? null : (
              <Stack screenOptions={{ headerShown: false }}>
                <Stack.Protected guard={signedIn}>
                  <Stack.Screen name="(app)" />
                </Stack.Protected>
                <Stack.Protected guard={!signedIn}>
                  <Stack.Screen name="(auth)" />
                </Stack.Protected>
              </Stack>
            )}
          </ThemeProvider>
        </QueryClientProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  )
}

const styles = StyleSheet.create({ root: { flex: 1 } })
