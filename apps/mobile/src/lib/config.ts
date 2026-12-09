/**
 * Where the API lives. Development defaults to the local API (the simulator
 * shares the Mac's localhost); a phone on the same Wi-Fi needs
 * `EXPO_PUBLIC_API_URL=http://<mac-ip>:3000` in apps/mobile/.env.local.
 * A release build only ever talks to an https origin.
 */
const PRODUCTION_URL = "https://calendar.muller.sh"

function resolveApiUrl(): string {
  const configured = process.env.EXPO_PUBLIC_API_URL
  const url = new URL(
    configured || (__DEV__ ? "http://localhost:3000" : PRODUCTION_URL)
  )
  if (!__DEV__ && url.protocol !== "https:") {
    throw new Error("EXPO_PUBLIC_API_URL must be https in a release build")
  }
  return url.origin
}

export const API_URL = resolveApiUrl()

/** `scheme` in app.json; the server trusts it as this app's origin. */
export const APP_SCHEME = "mullercalendar"
