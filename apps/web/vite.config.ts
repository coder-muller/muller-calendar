import { resolve } from "node:path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

// Same-origin API access: the browser only talks to the Vite origin, so the
// Host header is preserved (changeOrigin: false) for auth/OAuth later on.
const proxy = {
  "/api": { target: "http://localhost:3000", changeOrigin: false },
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": resolve(import.meta.dirname, "./src"),
    },
  },
  server: { proxy },
  preview: { proxy },
})
