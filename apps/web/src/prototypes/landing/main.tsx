import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { LazyMotion, domAnimation } from "motion/react"

import "@workspace/ui/globals.css"
import "./picker.css"
import { App } from "./harness"

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <LazyMotion features={domAnimation} strict>
      <App />
    </LazyMotion>
  </StrictMode>
)
