import { useState, type ReactNode } from "react"

import { ImportCardView } from "@/components/settings/import/import-card"
import {
  DEMO_SCENARIOS,
  demoState,
  type DemoScenario,
} from "@/components/settings/import/demo/demo-data"
import { useDemoFlow } from "@/components/settings/import/demo/use-demo-flow"

const PARAM = "data"

function initialScenario(): DemoScenario | "real" {
  try {
    const value = new URLSearchParams(window.location.search).get(PARAM)
    return DEMO_SCENARIOS.find((item) => item.id === value)?.id ?? "real"
  } catch {
    return "real"
  }
}

function DemoCard({ scenario }: { scenario: DemoScenario }) {
  const flow = useDemoFlow(demoState(scenario))
  return <ImportCardView flow={flow} />
}

/**
 * Development only: "Dados reais / Pior caso" for this page. Worst-case
 * reports (long and unbreakable names, 15 000 events, 200 listed skips, every
 * skip reason, every adjustment, failed rows, 0 and 1 event) feed the real
 * card components with no API. The choice lives in `?data=`.
 */
export default function DemoLayer({ children }: { children: ReactNode }) {
  const [scenario, setScenario] = useState<DemoScenario | "real">(
    initialScenario
  )

  const choose = (next: DemoScenario | "real") => {
    setScenario(next)
    try {
      const url = new URL(window.location.href)
      if (next === "real") url.searchParams.delete(PARAM)
      else url.searchParams.set(PARAM, next)
      window.history.replaceState(window.history.state, "", url)
    } catch {
      // The choice just does not survive a reload.
    }
  }

  return (
    <>
      {scenario === "real" ? (
        children
      ) : (
        <DemoCard key={scenario} scenario={scenario} />
      )}
      {/* Plain inline styles: this is dev chrome, not part of the design. */}
      <fieldset
        aria-label="Dados de demonstração"
        style={{
          border: 0,
          margin: 0,
          position: "fixed",
          bottom: "max(env(safe-area-inset-bottom), 1rem)",
          left: "50%",
          transform: "translateX(-50%)",
          zIndex: 50,
          display: "flex",
          gap: 2,
          maxWidth: "calc(100vw - 1rem)",
          overflowX: "auto",
          padding: 2,
          borderRadius: 8,
          background: "#d4d4d4",
          color: "#404040",
          font: "12px system-ui, sans-serif",
          boxShadow: "0 2px 8px rgb(0 0 0 / 0.3)",
        }}
      >
        {[{ id: "real" as const, label: "Dados reais" }, ...DEMO_SCENARIOS].map(
          (item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={scenario === item.id}
              onClick={() => choose(item.id)}
              style={{
                flexShrink: 0,
                padding: "8px 10px",
                borderRadius: 6,
                whiteSpace: "nowrap",
                border: 0,
                cursor: "pointer",
                font: "inherit",
                background: scenario === item.id ? "#fff" : "transparent",
                color: scenario === item.id ? "#000" : "inherit",
              }}
            >
              {item.label}
            </button>
          )
        )}
      </fieldset>
    </>
  )
}
