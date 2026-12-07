/**
 * Steps 10-14: export, settings, space switcher, the restricted intern and
 * the phone layout.
 */
/* oxlint-disable unicorn/consistent-function-scoping, unicorn/prefer-add-event-listener, typescript/no-unsafe-type-assertion, typescript/no-unnecessary-boolean-literal-compare, eslint/no-await-in-loop */
// Steps run one after another and wait on one thing at a time on purpose.
import { statSync } from "node:fs"

import type { Browser, Page } from "playwright-core"

import {
  at,
  block,
  openContext,
  openPage,
  PHONE,
  runStep,
  scrollGrid,
  sleep,
  until,
  type Api,
  type Login,
} from "./harness"
import type { CalendarCtx } from "./flows-calendar"

const WEEK = "/calendar?view=week&date=2026-12-07"

async function gotoCalendar(page: Page, baseUrl: string, path = WEEK) {
  await page.goto(baseUrl + path)
  await page.locator("[data-event-key]").first().waitFor()
}

async function download(page: Page, button: RegExp) {
  const [file] = await Promise.all([
    page.waitForEvent("download", { timeout: 60_000 }),
    page.getByRole("button", { name: button }).click(),
  ])
  const path = await file.path()
  return { name: file.suggestedFilename(), size: statSync(path).size }
}

// ---------------------------------------------------------------------------

async function step10(ctx: CalendarCtx) {
  const { page, baseUrl } = ctx
  await runStep(
    ctx.suite,
    "10-export",
    "export sheet: PDF and Excel downloads",
    [page],
    async (s) => {
      await gotoCalendar(page, baseUrl)
      await page.getByRole("button", { name: "Exportar agenda" }).click()
      const sheet = page.getByRole("dialog", { name: "Exportar agenda" })
      await sheet.waitFor()
      await sheet.getByRole("button", { name: /^Período/ }).waitFor()
      await s.shot(page, "sheet")
      const pdfButton = sheet.getByRole("button", {
        name: /^Exportar \d+ eventos? em PDF/,
      })
      s.data("pdfButton", await pdfButton.innerText())
      const pdf = await download(page, /^Exportar \d+ eventos? em PDF/)
      s.ok(pdf.size > 1000, `pdf size ${pdf.size}`)
      s.ok(pdf.name.endsWith(".pdf"), `pdf name ${pdf.name}`)
      s.data("pdfName", pdf.name)

      // The sheet closes once the file is out: open it again for the second format.
      await sleep(500)
      if (!(await sheet.isVisible())) {
        await page.getByRole("button", { name: "Exportar agenda" }).click()
        await sheet.waitFor()
      }
      await sheet.getByRole("radio", { name: "Excel" }).click({ force: true })
      await sheet.getByRole("button", { name: /em Excel/ }).waitFor()
      await s.shot(page, "sheet-excel")
      const xlsx = await download(page, /^Exportar \d+ eventos? em Excel/)
      s.ok(xlsx.size > 1000, `xlsx size ${xlsx.size}`)
      s.ok(xlsx.name.endsWith(".xlsx"), `xlsx name ${xlsx.name}`)
      s.data("xlsxName", xlsx.name)
      await page.keyboard.press("Escape")
      await sheet.waitFor({ state: "hidden" })
    }
  )
}

async function step11(ctx: CalendarCtx) {
  const { page, api, baseUrl } = ctx
  const heading = (name: string) =>
    page.getByRole("heading", { name, level: 1 })

  await runStep(
    ctx.suite,
    "11a-settings-space",
    "settings: space",
    [page],
    async (s) => {
      await page.goto(`${baseUrl}/settings/space`)
      await heading("Geral").waitFor()
      await page
        .getByRole("button", { name: /^Nome do espaço: Perf/ })
        .waitFor()
      await page.getByRole("button", { name: /^Nome do dono: Dono/ }).waitFor()
      await s.shot(page)
    }
  )

  await runStep(
    ctx.suite,
    "11b-settings-members",
    "settings: member access panel (change a calendar level, revert)",
    [page],
    async (s) => {
      await page.goto(`${baseUrl}/settings/members`)
      await heading("Membros").waitFor()
      const list = page.getByRole("list", { name: "Membros do espaço" })
      await list.getByRole("listitem").first().waitFor()
      s.ok((await list.getByRole("listitem").count()) >= 20, "members listed")
      await s.shot(page, "list")
      await page.getByRole("searchbox").fill("user30@perf.local")
      await page.getByRole("button", { name: /user30@perf\.local/ }).click()
      const panel = page.getByRole("dialog", { name: /^Acesso de/ })
      await panel.waitFor()
      await panel.getByRole("radiogroup", { name: "Nível de acesso" }).waitFor()
      await sleep(400)
      await s.shot(page, "panel")

      const memberOf = async () => {
        const res = await api.call("/api/spaces/members")
        const body = res.json as {
          members: {
            email: string
            access: {
              calendarAccess: {
                restricted: boolean
                levels: Record<string, string>
              }
            }
          }[]
        }
        return body.members.find((m) => m.email === "user30@perf.local")!
      }
      const geral = (await api.calendars()).find((c) => c.name === "Geral")!
      s.eq(
        (await memberOf()).access.calendarAccess.restricted,
        false,
        "starts unrestricted"
      )

      await panel.getByRole("switch", { name: "Todos os calendários" }).click()
      await until(
        "restricted",
        async () => (await memberOf()).access.calendarAccess.restricted
      )
      await panel
        .getByRole("radiogroup", { name: "Acesso a Geral" })
        .getByRole("radio", { name: "Só vê" })
        .click({ force: true })
      const changed = await until("Geral is read only", async () => {
        const m = await memberOf()
        return m.access.calendarAccess.levels[geral.id] === "read" ? m : null
      })
      s.eq(
        changed.access.calendarAccess.levels[geral.id],
        "read",
        "level in the API"
      )
      s.data("changedLevel", changed.access.calendarAccess.levels[geral.id])
      await sleep(300)
      await s.shot(page, "panel-changed")

      // Revert: back to all calendars.
      await panel.getByRole("switch", { name: "Todos os calendários" }).click()
      const back = await until("unrestricted again", async () => {
        const m = await memberOf()
        return m.access.calendarAccess.restricted ? null : m
      })
      s.eq(back.access.calendarAccess.restricted, false, "reverted")
      await page.keyboard.press("Escape")
      await panel.waitFor({ state: "hidden" })
    }
  )

  await runStep(
    ctx.suite,
    "11c-settings-invitations",
    "settings: invite an email, cancel it",
    [page],
    async (s) => {
      await page.goto(`${baseUrl}/settings/members`)
      await heading("Membros").waitFor()
      await page.getByRole("button", { name: "Convidar", exact: true }).click()
      const dialog = page.getByRole("dialog", {
        name: "Convidar para o espaço",
      })
      await dialog
        .getByRole("textbox", { name: "E-mails" })
        .fill("e2e-convite@exemplo.com")
      await dialog.getByRole("button", { name: "Adicionar" }).click()
      await s.shot(page, "dialog")
      await dialog
        .getByRole("button", { name: "Enviar convite", exact: true })
        .click()
      await dialog.getByText("1 convite enviado").waitFor()
      await dialog.getByRole("button", { name: "Concluir" }).click()
      await dialog.waitFor({ state: "hidden" })
      const invited = async () => {
        const res = await api.call("/api/spaces/members")
        return (
          (res.json as { invitations: { email: string }[] }).invitations ?? []
        ).filter((i) => i.email === "e2e-convite@exemplo.com")
      }
      await until(
        "invitation stored",
        async () => (await invited()).length === 1
      )
      const pending = page.getByRole("region", { name: /Convites pendentes/ })
      await pending.getByText("e2e-convite@exemplo.com").waitFor()
      await s.shot(page, "pending")
      await pending.getByRole("button", { name: /Cancelar convite/ }).click()
      const confirm = page.getByRole("alertdialog")
      if (await confirm.isVisible().catch(() => false))
        await confirm
          .getByRole("button", { name: /Cancelar convite|Confirmar|Sim/ })
          .first()
          .click()
      await until(
        "invitation cancelled",
        async () => (await invited()).length === 0
      )
      s.data("cancelled", true)
      await sleep(400)
      await s.shot(page, "after-cancel")
    }
  )

  await runStep(
    ctx.suite,
    "11d-settings-audit",
    "settings: audit list and details",
    [page],
    async (s) => {
      await page.goto(`${baseUrl}/settings/audit`)
      await heading("Auditoria").waitFor()
      const rows = page
        .locator("li")
        .filter({ has: page.locator(":scope > button[aria-expanded]") })
      await rows.first().waitFor()
      const count = await rows.count()
      s.ok(count >= 20, `audit rows ${count}`)
      s.data("auditRowsAtLeast20", count >= 20)
      await s.shot(page, "list", { mask: ["time", "main h2"] })
      const first = rows.first()
      const before = (await first.innerText()).length
      await first.locator(":scope > button[aria-expanded]").click()
      await first.locator(':scope > button[aria-expanded="true"]').waitFor()
      await until(
        "details rendered",
        async () => (await first.innerText()).length > before + 10
      )
      await s.shot(page, "details", { mask: ["time", "main h2"] })
      await first.locator(":scope > button[aria-expanded]").click()
      await first.locator(':scope > button[aria-expanded="false"]').waitFor()
    }
  )

  await runStep(
    ctx.suite,
    "11e-settings-import",
    "settings: import page",
    [page],
    async (s) => {
      await page.goto(`${baseUrl}/settings/import`)
      await heading("Importar").waitFor()
      await page
        .getByRole("button", { name: "Escolher arquivo do Google Agenda" })
        .waitFor()
      await s.shot(page)
    }
  )

  await runStep(
    ctx.suite,
    "11f-settings-account",
    "settings: account page",
    [page],
    async (s) => {
      await page.goto(`${baseUrl}/settings/account`)
      await heading("Conta").waitFor()
      await page.getByText("owner@perf.local").first().waitFor()
      await sleep(300)
      await s.shot(page)
    }
  )
}

async function step12(ctx: CalendarCtx) {
  const { page, baseUrl } = ctx
  await runStep(
    ctx.suite,
    "12-space-switcher",
    "space switcher lists spaces and switches",
    [page],
    async (s) => {
      await gotoCalendar(page, baseUrl)
      const trigger = page.getByRole("button", { name: /^Espaço atual:/ })
      await trigger.click()
      const list = page.getByRole("listbox", { name: "Suggestions" })
      await list.waitFor()
      const options = await list.getByRole("option").allInnerTexts()
      s.ok(options.length >= 3, `spaces listed: ${options.join(" | ")}`)
      s.data(
        "options",
        options.map((o) => o.replace(/\s+/g, " ").trim())
      )
      await s.shot(page, "open")
      await list.getByRole("option", { name: /^Perf Engenharia/ }).click()
      await until("switched", async () =>
        /Engenharia/.test(await trigger.innerText())
      )
      await page.locator("[data-event-key]").first().waitFor()
      const n = await page.locator("[data-event-id]").count()
      s.ok(n > 0, "the other space shows its events")
      s.data("otherSpaceBlocks", n)
      await sleep(500)
      await s.shot(page, "other-space")
      // Back to the main space.
      await trigger.click()
      await list.waitFor()
      await list.getByRole("option", { name: "Perf", exact: true }).click()
      await until(
        "back to Perf",
        async () =>
          /Perf/.test(await trigger.innerText()) &&
          !/Engenharia/.test(await trigger.innerText())
      )
      await page.locator("[data-event-key]").first().waitFor()
    }
  )
}

async function step13(
  ctx: CalendarCtx,
  browser: Browser,
  intern: Login,
  internApi: Api
) {
  const context = await openContext(browser, ctx.baseUrl, intern, {
    width: 1440,
    height: 900,
  })
  const page = await openPage(context, "intern")
  await runStep(
    ctx.suite,
    "13-restricted-intern",
    "intern: only granted calendars, read-only events can't be edited",
    [page],
    async (s) => {
      const cals = await internApi.calendars()
      const visible = cals.filter((c) => c.access !== "none")
      s.ok(visible.length > 0, "intern has calendars")
      await gotoCalendar(page, ctx.baseUrl)
      const side = page.getByRole("list", { name: "Calendários do espaço" })
      await side.getByRole("checkbox").first().waitFor()
      const names = (
        await side
          .getByRole("checkbox")
          .evaluateAll((els) =>
            els.map(
              (e) =>
                e.getAttribute("aria-label")?.replace(/^Mostrar /, "") ?? ""
            )
          )
      ).toSorted()
      const mine = (
        await page
          .getByRole("region", { name: "Calendários" })
          .getByRole("checkbox")
          .evaluateAll((els) =>
            els.map(
              (e) =>
                e.getAttribute("aria-label")?.replace(/^Mostrar /, "") ?? ""
            )
          )
      ).toSorted()
      s.data("sidebarCalendars", mine)
      const allowed = new Set(visible.map((c) => c.name))
      s.ok(
        names.every((n) => allowed.has(n)),
        `sidebar ${names.join(",")} within API ${[...allowed].join(",")}`
      )
      s.ok(
        mine.length < 21,
        `restricted sidebar (${mine.length} calendars, not all 21)`
      )
      // Every block on the grid belongs to a granted calendar.
      const labels = await page
        .locator("[data-event-id]")
        .evaluateAll((els) =>
          els.map((e) => e.getAttribute("aria-label") ?? "")
        )
      const stray = labels.filter(
        (l) => ![...allowed].some((n) => l.includes(`, ${n}`))
      )
      s.eq(
        stray.length,
        0,
        `events outside granted calendars: ${stray.slice(0, 3).join(" / ")}`
      )

      const readOnly = visible
        .filter((c) => c.access === "read")
        .map((c) => c.name)
      const writable = visible
        .filter((c) => c.access === "write")
        .map((c) => c.name)
      s.data("readOnly", readOnly.toSorted())
      s.data("writable", writable.toSorted())
      const readBlock = page
        .locator(
          readOnly
            .map((n) => `[data-event-id][aria-label*=", ${n}"]`)
            .join(", ")
        )
        .first()
      await readBlock.waitFor()
      s.eq(
        await readBlock.getAttribute("aria-roledescription"),
        null,
        "read-only block is not draggable"
      )
      const title = (await readBlock.getAttribute("aria-label"))!.split(",")[0]
      await readBlock.scrollIntoViewIfNeeded()
      await readBlock.click()
      const peek = page.getByRole("dialog").first()
      await peek.waitFor()
      s.eq(
        await peek.getByRole("button", { name: "Editar evento" }).count(),
        0,
        "no edit action on a read-only event"
      )
      s.eq(
        await peek.getByRole("button", { name: "Excluir evento" }).count(),
        0,
        "no delete action on a read-only event"
      )
      s.data(
        "readOnlyPeekActions",
        (await peek.getByRole("button").allInnerTexts())
          .map((t) => t.trim())
          .filter(Boolean)
      )
      await page.keyboard.press("E")
      await sleep(300)
      s.eq(
        await page.getByRole("dialog", { name: "Editar evento" }).count(),
        0,
        "E does not open the editor"
      )
      await s.shot(page, "read-only-peek", { mask: ["[role=dialog] p"] })
      await page.keyboard.press("Escape")
      s.ok(title.length > 0, "read-only event title")

      // The API refuses the write too (intentional 403).
      const rows = await internApi.events(
        at("2026-12-07", "00:00"),
        at("2026-12-14", "00:00")
      )
      const ro = rows.find((r) => r.canEdit === false)
      s.ok(Boolean(ro), "API marks a read-only event canEdit=false")
      const res = await internApi.call(
        `/api/spaces/events/${encodeURIComponent(ro!.eventId)}`,
        {
          method: "PUT",
          body: {
            calendarId: ro!.calendarId,
            title: "E2E hack",
            allDay: false,
            start: ro!.start,
            end: ro!.end,
          },
        }
      )
      s.eq(res.status, 403, "PUT on a read-only event")
      s.data("putReadOnlyStatus", res.status)

      // A writable calendar's event can be edited.
      const writeBlock = page
        .locator(
          writable
            .map(
              (n) =>
                `[data-event-id][aria-roledescription][aria-label*=", ${n}"]`
            )
            .join(", ")
        )
        .first()
      await writeBlock.waitFor()
      s.eq(
        await writeBlock.getAttribute("aria-roledescription"),
        "evento arrastável",
        "writable block is draggable"
      )
      await scrollGrid(page, 8 * 60)
      await page.mouse.move(720, 24)
      await s.shot(page, "week")
    }
  )
  await context.close()
}

async function step14(ctx: CalendarCtx, browser: Browser, owner: Login) {
  const context = await openContext(browser, ctx.baseUrl, owner, PHONE, {
    touch: true,
  })
  const page = await openPage(context, "phone")
  await runStep(
    ctx.suite,
    "14-phone",
    "phone: load, next / swipe, event opens in the drawer",
    [page],
    async (s) => {
      await ctx.api.createEvent({
        calendarId: ctx.generalId,
        title: "E2E Telefone",
        start: at("2026-12-07", "01:00"),
        end: at("2026-12-07", "02:00"),
      })
      await gotoCalendar(page, ctx.baseUrl, "/calendar?date=2026-12-07")
      const title = async () =>
        (await page.locator("h1 + p").first().innerText()).trim()
      const first = await title()
      s.data("range", first)
      s.eq(
        (await page.locator("div[data-day]").count()) >= 3,
        true,
        "three day columns"
      )
      await scrollGrid(page, 2 * 60)
      await s.shot(page, "week")

      await page.getByRole("button", { name: "Próximos 3 dias" }).tap()
      await until("next period", async () => (await title()) !== first)
      const second = await title()
      s.data("rangeAfterNext", second)
      await page.getByRole("button", { name: "3 dias anteriores" }).tap()
      await until("back", async () => (await title()) === first)

      // Swipe left on the grid: the next period.
      await scrollGrid(page, 2 * 60)
      await swipe(page, 340, 60, 330)
      await until(
        "swiped to next period",
        async () => (await title()) === second
      )
      s.data("swipedRange", await title())
      await swipe(page, 60, 340, 330)
      await until("swiped back", async () => (await title()) === first)

      await scrollGrid(page, 2 * 60)
      const ev = block(page, "E2E Telefone").first()
      await ev.waitFor()
      await ev.tap()
      const drawer = page.getByRole("dialog", { name: "E2E Telefone" })
      await drawer.waitFor()
      s.ok(
        /segunda-feira, 7 de dezembro/.test(await drawer.innerText()),
        "drawer shows the event"
      )
      await sleep(400)
      await s.shot(page, "drawer")
      await page.keyboard.press("Escape")
      await drawer.waitFor({ state: "hidden" })
    }
  )
  await context.close()
}

/** A horizontal one-finger swipe through CDP touch events. */
async function swipe(page: Page, fromX: number, toX: number, y: number) {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: fromX, y }],
  })
  const steps = 10
  for (let i = 1; i <= steps; i++) {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: fromX + ((toX - fromX) * i) / steps, y }],
    })
    await sleep(16)
  }
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  })
  await cdp.detach()
}

export async function runAppFlows(
  ctx: CalendarCtx,
  browser: Browser,
  logins: { owner: Login; intern: Login },
  internApi: Api
) {
  await step10(ctx)
  await step11(ctx)
  await step12(ctx)
  await step13(ctx, browser, logins.intern, internApi)
  await step14(ctx, browser, logins.owner)
}
