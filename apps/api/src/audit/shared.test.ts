import { describe, expect, test } from "bun:test"

import {
  actionsAtLeast,
  actionsIn,
  AUDIT_ACTIONS,
  AUDIT_DOMAINS,
  AUDIT_RISKS,
  compareRisk,
  domainOf,
  isAuditAction,
  riskOf,
} from "./shared"

const ALL = Object.keys(AUDIT_ACTIONS).filter(isAuditAction)

describe("audit actions", () => {
  test("every action has a known domain and risk", () => {
    for (const action of ALL) {
      expect(AUDIT_DOMAINS).toContain(domainOf(action)!)
      expect(AUDIT_RISKS).toContain(riskOf(action))
    }
  })

  test("every domain has at least one action", () => {
    for (const domain of AUDIT_DOMAINS) {
      expect(actionsIn(domain).length).toBeGreaterThan(0)
    }
  })

  test("recognizes only cataloged actions", () => {
    expect(isAuditAction("event.create")).toBe(true)
    expect(isAuditAction("event.explode")).toBe(false)
    expect(isAuditAction("toString")).toBe(false)
    expect(isAuditAction(3)).toBe(false)
  })

  test("an unknown action reads as low risk and no domain", () => {
    expect(riskOf("nope.nothing")).toBe("low")
    expect(domainOf("nope.nothing")).toBeNull()
  })
})

describe("risk filters", () => {
  test("low lists everything and each level narrows it", () => {
    const low = actionsAtLeast("low")
    const medium = actionsAtLeast("medium")
    const high = actionsAtLeast("high")
    expect(low).toHaveLength(ALL.length)
    expect(medium.length).toBeLessThan(low.length)
    expect(high.length).toBeLessThan(medium.length)
    for (const action of high) expect(medium).toContain(action)
    for (const action of medium) expect(low).toContain(action)
  })

  test("medium includes medium and high, never low", () => {
    const medium = actionsAtLeast("medium")
    expect(medium).toContain("event.delete")
    expect(medium).toContain("member.remove")
    expect(medium).not.toContain("event.create")
  })

  test("orders risks", () => {
    expect(compareRisk("low", "high")).toBeLessThan(0)
    expect(compareRisk("high", "low")).toBeGreaterThan(0)
    expect(compareRisk("medium", "medium")).toBe(0)
  })
})
