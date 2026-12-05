// The layout feature (the risk pill's `layoutId`) is not in `domAnimation`.
// This file exists so `LazyMotion` can fetch it on demand, as its own chunk,
// instead of every settings page paying for it.
export { domMax as default } from "motion/react"
