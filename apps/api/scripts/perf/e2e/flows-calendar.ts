/**
 * Steps 1-9: the calendar itself (views, navigation, create / edit / drag /
 * resize / delete + undo, recurrence, context menu, palette, sidebar).
 * Every fixture title starts with "E2E " so the API can find what a step made.
 */
/* oxlint-disable unicorn/consistent-function-scoping, unicorn/prefer-add-event-listener, typescript/no-unsafe-type-assertion, typescript/no-unnecessary-boolean-literal-compare, eslint/no-await-in-loop */
// Steps run one after another and wait on one thing at a time on purpose.
import type { Locator, Page } from "playwright-core"

import {
  at,
  block,
  createSuite,
  localDay,
  localTime,
  runStep,
  scrollGrid,
  sleep,
  slotPoint,
  until,
  type Api,
  type Step,
} from "./harness"

type Suite = ReturnType<typeof createSuite>
export type CalendarCtx = {
  suite: Suite
  page: Page
  api: Api
  baseUrl: string
  /** Id of the "Geral" calendar (write access for the owner). */
  generalId: string
}

const THURSDAYS = ["2026-12-10", "2026-12-17", "2026-12-24", "2026-12-31"]
const WEEK = "/calendar?view=week&date=2026-12-07"
const q = (view: string, date: string) => `/calendar?view=${view}&date=${date}`

async function gotoCalendar(page: Page, baseUrl: string, path = WEEK) {
  await page.goto(baseUrl + path)
  await page.locator("[data-event-key]").first().waitFor()
}

/** Title (h1) and range (paragraph under it) of the toolbar. */
async function toolbarTitle(page: Page) {
  const h1 = page.locator("h1").first()
  await h1.waitFor()
  return {
    title: (await h1.innerText()).trim(),
    range: (await page.locator("h1 + p").first().innerText()).trim(),
  }
}

/** What a combobox / select-like control shows (an input's value or its text). */
const shown = (field: Locator) =>
  field
    .evaluate((el) => (el as HTMLInputElement).value || el.textContent || "")
    .then((v) => v.trim())

/** The drop is over: nothing is being dragged and the drop animation had time to end. */
async function dragSettled(page: Page) {
  await until(
    "drag ended",
    async () =>
      (await page.locator("[data-drag], [data-dragging]").count()) === 0
  )
  await sleep(600)
}

const params = (page: Page) => new URL(page.url()).searchParams

/** Waits for the sheet to close and the block to show up on the grid. */
async function savedAndVisible(page: Page, title: string, dialog: string) {
  await page.getByRole("dialog", { name: dialog }).waitFor({ state: "hidden" })
  await block(page, title).first().waitFor()
}

/** Opens the peek of a block and returns its dialog. */
async function openPeek(page: Page, title: string) {
  await block(page, title).first().click()
  const peek = page.getByRole("dialog", { name: title })
  await peek.waitFor()
  return peek
}

async function editFromPeek(page: Page, title: string) {
  const peek = await openPeek(page, title)
  await peek.getByRole("button", { name: "Editar evento" }).click()
  const sheet = page.getByRole("dialog", { name: "Editar evento" })
  await sheet.waitFor()
  return sheet
}

// ---------------------------------------------------------------------------

async function step1(ctx: CalendarCtx) {
  const { page, baseUrl } = ctx
  await runStep(
    ctx.suite,
    "01-views",
    "week / day / month, navigation, today, mini-month",
    [page],
    async (s) => {
      await gotoCalendar(page, baseUrl)
      await scrollGrid(page, 8 * 60)
      s.ok(
        (await page.locator("[data-event-id]").count()) > 20,
        "week has events"
      )
      const week = await toolbarTitle(page)
      s.data("week", week)
      s.ok(/dez/.test(week.range), `week range "${week.range}"`)
      s.eq(
        await page.getByRole("radio", { name: "Semana" }).isChecked(),
        true,
        "week selected"
      )
      await s.shot(page, "week")

      // Day view (radio of the segmented control).
      await page.getByRole("radio", { name: "Dia" }).click({ force: true })
      await page.waitForFunction(
        () => new URL(location.href).searchParams.get("view") === "day"
      )
      await page.locator("[data-event-key]").first().waitFor()
      const day = await toolbarTitle(page)
      s.data("day", day)
      s.ok(
        /segunda-feira, 7 de dezembro/.test(day.range),
        `day range "${day.range}"`
      )
      s.eq(await page.locator("div[data-day]").count(), 1, "one day column")
      await scrollGrid(page, 8 * 60)
      await s.shot(page, "day")

      // Month view.
      await page.getByRole("radio", { name: "Mês" }).click({ force: true })
      await page.waitForFunction(
        () => new URL(location.href).searchParams.get("view") === "month"
      )
      await page.locator("[data-event-key]").first().waitFor()
      const month = await toolbarTitle(page)
      s.data("month", month)
      s.ok(
        /1 – 31 de dezembro/.test(month.range),
        `month range "${month.range}"`
      )
      await s.shot(page, "month")

      // Prev / next on the week view.
      await page.getByRole("radio", { name: "Semana" }).click({ force: true })
      await page.waitForFunction(
        () =>
          (new URL(location.href).searchParams.get("view") ?? "week") === "week"
      )
      await page.getByRole("button", { name: "Próxima semana" }).click()
      await page.waitForFunction(
        () => new URL(location.href).searchParams.get("date") === "2026-12-14"
      )
      await page.locator("[data-event-key]").first().waitFor()
      const next = await toolbarTitle(page)
      s.data("nextWeek", next)
      s.ok(/13 – 19 dez/.test(next.range), `next week range "${next.range}"`)
      await page.getByRole("button", { name: "Semana anterior" }).click()
      await page.getByRole("button", { name: "Semana anterior" }).click()
      await page.waitForFunction(
        () => new URL(location.href).searchParams.get("date") === "2026-11-30"
      )
      const prev = await toolbarTitle(page)
      s.data("prevWeek", prev)
      s.ok(
        /29 nov – 5 dez|nov/.test(prev.range),
        `prev week range "${prev.range}"`
      )

      // Today.
      await page.getByRole("button", { name: "Ir para hoje" }).click()
      await until(
        "back on today's week",
        async () => (await toolbarTitle(page)).range === week.range
      )
      await page.locator("[data-event-key]").first().waitFor()

      // Mini month: click a date.
      await page
        .getByRole("button", { name: /^quarta-feira, 16 de dezembro de 2026/ })
        .click()
      await page.waitForFunction(
        () => new URL(location.href).searchParams.get("date") === "2026-12-16"
      )
      await page.locator('div[data-day="2026-12-16"]').waitFor()
      s.eq(params(page).get("date"), "2026-12-16", "mini-month date")
      s.data("miniMonthRange", (await toolbarTitle(page)).range)
      await scrollGrid(page, 8 * 60)
      await s.shot(page, "mini-month-date")
    }
  )
}

async function step2(ctx: CalendarCtx) {
  const { page, api, baseUrl } = ctx
  await runStep(
    ctx.suite,
    "02-create",
    "create a timed event by dragging on the grid, persists",
    [page],
    async (s) => {
      await gotoCalendar(page, baseUrl)
      await scrollGrid(page, 60)
      const from = await slotPoint(page, "2026-12-09", 3 * 60 + 2)
      const to = await slotPoint(page, "2026-12-09", 4 * 60 + 30)
      await page.mouse.move(from.x, from.y)
      await page.mouse.down()
      await page.mouse.move(from.x, from.y + 20, { steps: 4 })
      await page.mouse.move(to.x, to.y - 3, { steps: 8 })
      await page.mouse.up()
      const sheet = page.getByRole("dialog", { name: "Novo evento" })
      await sheet.waitFor()
      s.eq(
        await shown(sheet.getByRole("combobox", { name: "Hora de início" })),
        "03:00",
        "start time"
      )
      s.eq(
        await shown(sheet.getByRole("combobox", { name: "Hora de término" })),
        "04:30",
        "end time"
      )
      s.ok(
        (
          await shown(sheet.getByRole("combobox", { name: "Calendário" }))
        ).startsWith("Geral"),
        "calendar is Geral"
      )
      await sheet.getByRole("textbox", { name: "Título" }).fill("E2E Criado")
      await s.shot(page, "sheet")
      await sheet.getByRole("button", { name: "Criar evento" }).click()
      await savedAndVisible(page, "E2E Criado", "Novo evento")
      const [created] = await until("created event in the API", async () => {
        const rows = await api.byTitle("E2E Criado")
        return rows.length ? rows : null
      })
      s.eq(localDay(created.start), "2026-12-09", "API day")
      s.eq(localTime(created.start), "03:00", "API start")
      s.eq(localTime(created.end), "04:30", "API end")
      s.data("created", {
        day: localDay(created.start),
        start: localTime(created.start),
        end: localTime(created.end),
      })
      await page.reload()
      await block(page, "E2E Criado").first().waitFor()
      s.eq(
        await block(page, "E2E Criado").count(),
        1,
        "still there after reload"
      )
      await scrollGrid(page, 60)
      await s.shot(page, "after-reload")
    }
  )
}

async function step3(ctx: CalendarCtx) {
  const { page, api, baseUrl } = ctx
  await runStep(
    ctx.suite,
    "03-edit-history",
    "open the peek, edit the title, history shows it",
    [page],
    async (s) => {
      await api.createEvent({
        calendarId: ctx.generalId,
        title: "E2E Original",
        start: at("2026-12-08", "03:00"),
        end: at("2026-12-08", "04:00"),
      })
      await gotoCalendar(page, baseUrl)
      await scrollGrid(page, 60)
      const peek = await openPeek(page, "E2E Original")
      s.ok(
        /terça-feira, 8 de dezembro/.test(await peek.innerText()),
        "peek shows the day"
      )
      await s.shot(page, "peek")
      await peek.getByRole("button", { name: "Editar evento" }).click()
      const sheet = page.getByRole("dialog", { name: "Editar evento" })
      await sheet.getByRole("textbox", { name: "Título" }).fill("E2E Renomeado")
      await s.shot(page, "sheet")
      await sheet.getByRole("button", { name: "Salvar" }).click()
      await savedAndVisible(page, "E2E Renomeado", "Editar evento")
      const [row] = await until("renamed event", async () => {
        const rows = await api.byTitle("E2E Renomeado")
        return rows.length ? rows : null
      })
      s.eq(
        await api.byTitle("E2E Original").then((r) => r.length),
        0,
        "original title is gone"
      )
      // History card: "Ver histórico" from the peek.
      const peek2 = await openPeek(page, "E2E Renomeado")
      await peek2.getByRole("button", { name: "Ver histórico" }).click()
      const history = page.getByRole("region", { name: "Histórico" })
      await history.waitFor()
      await history.getByRole("listitem").first().waitFor()
      const entries = await history.getByRole("listitem").allInnerTexts()
      s.ok(
        entries.length >= 2,
        `history has created + updated (${entries.length})`
      )
      s.ok(
        entries.some((e) => /criou/.test(e)) &&
          entries.some((e) => /renomeou|editou|alterou|atualiz/i.test(e)),
        `history texts: ${entries.join(" | ")}`
      )
      s.data(
        "historyEntries",
        [
          ...new Set(entries.map((e) => e.match(/Você [^\n]+/)?.[0] ?? "")),
        ].toSorted()
      )
      const activity = await api.activity(row.eventId)
      s.eq(activity.status, 200, "activity endpoint")
      await s.shot(page, "history", { mask: ["time"] })
    }
  )
}

async function step4(ctx: CalendarCtx) {
  const { page, api, baseUrl } = ctx
  await runStep(
    ctx.suite,
    "04-drag-resize",
    "drag an event to another day/time and resize it",
    [page],
    async (s) => {
      await api.createEvent({
        calendarId: ctx.generalId,
        title: "E2E Arrastar",
        start: at("2026-12-11", "05:00"),
        end: at("2026-12-11", "06:00"),
      })
      await gotoCalendar(page, baseUrl)
      await scrollGrid(page, 60)
      const ev = block(page, "E2E Arrastar").first()
      await ev.waitFor()
      await sleep(300)
      const box = (await ev.boundingBox())!
      const col = await slotPoint(page, "2026-12-11", 0)
      const gx = box.x + box.width / 2
      const gy = box.y + 20
      await page.mouse.move(gx, gy)
      await page.mouse.down()
      await page.mouse.move(gx + 20, gy + 8, { steps: 4 })
      await page.mouse.move(gx + col.width, gy + 56, { steps: 12 })
      await sleep(100)
      // Mid-drag the overlay is up: a screenshot (which fast-forwards CSS animations) would disturb the drop.
      s.ok(
        (await page.locator("[data-drag], [data-dragging]").count()) > 0,
        "a drag is in progress"
      )
      await page.mouse.up()
      const moved = await until("moved event", async () => {
        const [row] = await api.byTitle("E2E Arrastar")
        return row && localDay(row.start) === "2026-12-12" ? row : null
      })
      s.eq(localDay(moved.start), "2026-12-12", "moved to Saturday")
      const startedAt = localTime(moved.start)
      s.ok(
        ["05:45", "06:00", "06:15"].includes(startedAt),
        `moved start ${startedAt} is about 06:00`
      )
      s.eq(
        (new Date(moved.end).getTime() - new Date(moved.start).getTime()) /
          60_000,
        60,
        "duration kept"
      )
      s.data("moved", {
        day: localDay(moved.start),
        start: startedAt,
        end: localTime(moved.end),
      })
      await sleep(400)
      await dragSettled(page)
      s.eq(
        await block(page, "E2E Arrastar").first().getAttribute("aria-label"),
        `E2E Arrastar, ${startedAt} a ${localTime(moved.end)}, Geral`,
        "block label after the move"
      )

      // Resize the bottom edge by one hour.
      // Reload: the resize starts from what the server holds, with no lifted card left over from the drop.
      await page.reload()
      await block(page, "E2E Arrastar").first().waitFor()
      await scrollGrid(page, 60)
      await sleep(300)
      const ev2 = block(page, "E2E Arrastar").first()
      const b2 = (await ev2.boundingBox())!
      const hx = b2.x + b2.width / 2
      const hy = b2.y + b2.height - 2
      await page.mouse.move(hx, hy)
      await page.mouse.down()
      await page.mouse.move(hx, hy + 10, { steps: 4 })
      await page.mouse.move(hx, hy + 56, { steps: 8 })
      await page.mouse.up()
      await sleep(800)
      const resized = await until("resized event", async () => {
        const [row] = await api.byTitle("E2E Arrastar")
        return row &&
          new Date(row.end).getTime() - new Date(row.start).getTime() >
            90 * 60_000
          ? row
          : null
      })
      const minutes =
        (new Date(resized.end).getTime() - new Date(resized.start).getTime()) /
        60_000
      s.ok(minutes >= 105 && minutes <= 135, `resized to ${minutes} min`)
      s.eq(resized.start, moved.start, "start untouched by resize")
      s.data("resized", {
        start: localTime(resized.start),
        end: localTime(resized.end),
        minutes,
      })
      await dragSettled(page)
      await scrollGrid(page, 60)
      await s.shot(page, "after")
    }
  )
}

async function step5(ctx: CalendarCtx) {
  const { page, api, baseUrl } = ctx
  await runStep(
    ctx.suite,
    "05-delete-undo",
    "delete (confirm dialog) and Undo from the toast",
    [page],
    async (s) => {
      await api.createEvent({
        calendarId: ctx.generalId,
        title: "E2E Excluir",
        start: at("2026-12-07", "03:00"),
        end: at("2026-12-07", "04:00"),
      })
      await gotoCalendar(page, baseUrl)
      await scrollGrid(page, 60)
      const [before] = await api.byTitle("E2E Excluir")
      const peek = await openPeek(page, "E2E Excluir")
      await peek.getByRole("button", { name: "Excluir evento" }).click()
      const confirm = page.getByRole("alertdialog", {
        name: /Excluir “E2E Excluir”\?/,
      })
      await confirm.waitFor()
      await s.shot(page, "confirm")
      await confirm.getByRole("button", { name: "Excluir" }).click()
      await confirm.waitFor({ state: "hidden" })
      await until(
        "event gone",
        async () => (await api.byTitle("E2E Excluir")).length === 0
      )
      s.eq(await block(page, "E2E Excluir").count(), 0, "block removed")
      await page.getByRole("button", { name: "Desfazer" }).click()
      const restored = await until("restored event", async () => {
        const [row] = await api.byTitle("E2E Excluir")
        return row ?? null
      })
      s.eq(restored.eventId, before.eventId, "same id after undo")
      await block(page, "E2E Excluir").first().waitFor()
      s.data("restoredSameId", restored.eventId === before.eventId)
      // The Delete key twice (peek -> confirm) also works.
      const peek2 = await openPeek(page, "E2E Excluir")
      await peek2.getByRole("button", { name: "Excluir evento" }).waitFor()
      await page.keyboard.press("Delete")
      const confirm2 = page.getByRole("alertdialog", { name: /Excluir/ })
      await confirm2.waitFor()
      await sleep(500)
      await page.keyboard.press("Delete")
      await until(
        "event deleted again",
        async () => (await api.byTitle("E2E Excluir")).length === 0
      )
      await page.getByRole("button", { name: "Desfazer" }).click()
      await until(
        "event restored again",
        async () => (await api.byTitle("E2E Excluir")).length === 1
      )
      await block(page, "E2E Excluir").first().waitFor()
      await scrollGrid(page, 60)
      await s.shot(page, "after")
    }
  )
}

async function step6(ctx: CalendarCtx) {
  const { page, api, baseUrl } = ctx
  await runStep(
    ctx.suite,
    "06-recurring",
    "weekly event: edit this occurrence vs all",
    [page],
    async (s) => {
      await gotoCalendar(page, baseUrl)
      await scrollGrid(page, 60)
      const from = await slotPoint(page, "2026-12-10", 2 * 60 + 2)
      await page.mouse.dblclick(from.x, from.y)
      const sheet = page.getByRole("dialog", { name: "Novo evento" })
      await sheet.waitFor()
      await sheet.getByRole("textbox", { name: "Título" }).fill("E2E Semanal")
      await sheet.getByRole("button", { name: /^Repetir:/ }).click()
      await page.getByRole("menuitemradio", { name: "Toda quinta" }).click()
      await sheet
        .getByRole("button", { name: /^Repetir: Toda quinta/ })
        .waitFor()
      await sheet.getByRole("button", { name: "Criar evento" }).click()
      await savedAndVisible(page, "E2E Semanal", "Novo evento")
      const titles = async () => {
        const rows = await api.byTitle("E2E Semanal", THURSDAYS)
        return Object.fromEntries(rows.map((r) => [localDay(r.start), r.title]))
      }
      const created = await until("weekly occurrences", async () => {
        const t = await titles()
        return Object.keys(t).length >= 4 ? t : null
      })
      s.eq(created["2026-12-10"], "E2E Semanal", "first occurrence")
      s.eq(created["2026-12-17"], "E2E Semanal", "second occurrence")
      s.ok(
        Boolean(created["2026-12-24"] && created["2026-12-31"]),
        "later occurrences exist"
      )

      // This occurrence only.
      const edit1 = await editFromPeek(page, "E2E Semanal")
      await edit1
        .getByRole("textbox", { name: "Título" })
        .fill("E2E Semanal só esta")
      await edit1.getByRole("button", { name: "Salvar" }).click()
      const scope = page.getByRole("dialog", {
        name: "Editar evento recorrente",
      })
      await scope.waitFor()
      await s.shot(page, "scope")
      s.eq(
        await scope
          .getByRole("radio", { name: /^Somente este evento/ })
          .isChecked(),
        true,
        "default scope is this occurrence"
      )
      await scope.getByRole("button", { name: "Salvar" }).click()
      await scope.waitFor({ state: "hidden" })
      const afterThis = await until(
        "only this occurrence renamed",
        async () => {
          const t = await titles()
          return t["2026-12-10"] === "E2E Semanal só esta" ? t : null
        }
      )
      s.eq(
        afterThis["2026-12-17"],
        "E2E Semanal",
        "other occurrences untouched"
      )
      s.data("afterThis", afterThis)

      // All occurrences, from the next week's.
      await page.getByRole("button", { name: "Próxima semana" }).click()
      await page.waitForFunction(
        () => new URL(location.href).searchParams.get("date") === "2026-12-14"
      )
      await block(page, "E2E Semanal").first().waitFor()
      await scrollGrid(page, 60)
      const edit2 = await editFromPeek(page, "E2E Semanal")
      await edit2
        .getByRole("textbox", { name: "Título" })
        .fill("E2E Semanal todas")
      await edit2.getByRole("button", { name: "Salvar" }).click()
      const scope2 = page.getByRole("dialog", {
        name: "Editar evento recorrente",
      })
      await scope2.waitFor()
      await scope2.getByText("Todos os eventos", { exact: true }).click()
      await scope2.getByRole("button", { name: "Salvar" }).click()
      await scope2.waitFor({ state: "hidden" })
      const afterAll = await until("all occurrences renamed", async () => {
        const t = await titles()
        return t["2026-12-24"] === "E2E Semanal todas" ? t : null
      })
      s.eq(afterAll["2026-12-17"], "E2E Semanal todas", "edited occurrence")
      s.eq(afterAll["2026-12-31"], "E2E Semanal todas", "last occurrence")
      s.data("afterAll", afterAll)
      await sleep(300)
      await s.shot(page, "after-all")
    }
  )
}

async function step7(ctx: CalendarCtx) {
  const { page, api, baseUrl } = ctx
  await runStep(
    ctx.suite,
    "07-context-menu",
    "right-click menu at the cursor, Duplicate",
    [page],
    async (s) => {
      await api.createEvent({
        calendarId: ctx.generalId,
        title: "E2E Menu",
        start: at("2026-12-09", "05:00"),
        end: at("2026-12-09", "06:00"),
      })
      await gotoCalendar(page, baseUrl)
      await scrollGrid(page, 60)
      const ev = block(page, "E2E Menu").first()
      await ev.waitFor()
      const box = (await ev.boundingBox())!
      const click = { x: box.x + 24, y: box.y + 12 }
      await page.mouse.click(click.x, click.y, { button: "right" })
      const menu = page.getByRole("menu", { name: "Ações de E2E Menu" })
      await menu.waitFor()
      const m = (await menu.boundingBox())!
      s.ok(
        Math.abs(m.x - click.x) <= 40 && Math.abs(m.y - click.y) <= 40,
        `menu at the cursor (${m.x},${m.y}) vs (${click.x},${click.y})`
      )
      for (const name of [
        "Abrir",
        "Editar evento",
        "Duplicar",
        "Mover para",
        "Ver histórico",
        "Excluir evento",
      ])
        await menu.getByRole("menuitem", { name }).waitFor()
      await s.shot(page, "menu")
      await menu.getByRole("menuitem", { name: "Duplicar" }).click()
      const copies = await until("duplicate in the API", async () => {
        const rows = await api.byTitle("E2E Menu")
        return rows.length >= 2 ? rows : null
      })
      s.eq(copies.length, 2, "two events after duplicate")
      s.eq(copies[0].calendarId, copies[1].calendarId, "same calendar")
      s.eq(copies[0].start, copies[1].start, "same time")
      s.data(
        "copies",
        copies.map((c) => ({
          title: c.title,
          start: localTime(c.start),
          end: localTime(c.end),
        }))
      )
      await until(
        "two blocks",
        async () => (await block(page, "E2E Menu").count()) >= 2
      )
      await sleep(500)
      await scrollGrid(page, 60)
      await s.shot(page, "after-duplicate")
    }
  )
}

async function step8(ctx: CalendarCtx) {
  const { page, baseUrl } = ctx
  await runStep(
    ctx.suite,
    "08-palette",
    "palette: search 'reunião', Enter opens the event, a command",
    [page],
    async (s) => {
      await gotoCalendar(page, baseUrl)
      await page.keyboard.press("Control+k")
      const input = page.locator('[data-search-palette] input[role="combobox"]')
      await input.waitFor()
      await page.keyboard.type("reunião")
      const options = page
        .getByRole("listbox", { name: "Resultados" })
        .getByRole("option")
      await until("search rows", async () => (await options.count()) >= 5)
      await page
        .getByRole("status")
        .filter({ hasText: "Pesquisando" })
        .waitFor({ state: "hidden" })
        .catch(() => undefined)
      await until("search settled", async () => {
        const a = await options.count()
        await sleep(250)
        return a === (await options.count()) && a >= 5
      })
      const rows = await options.allInnerTexts()
      s.ok(
        rows.some((r) => /reuni/i.test(r)),
        "rows match the query"
      )
      s.data(
        "firstRows",
        rows.slice(0, 5).map((r) => r.replace(/\s+/g, " ").trim())
      )
      s.data("rowCount", rows.length)
      await s.shot(page, "results")
      await page.keyboard.press("Enter")
      const sheet = page.getByRole("dialog", { name: "Editar evento" })
      await sheet.waitFor()
      s.ok(
        (await sheet.getByRole("textbox", { name: "Título" }).inputValue())
          .length > 0,
        "event opened with a title"
      )
      await page.keyboard.press("Escape")
      await sheet.waitFor({ state: "hidden" })

      // A command: go to the audit settings.
      await page.keyboard.press("Control+k")
      await input.waitFor()
      await page.keyboard.type("Auditoria")
      const cmd = page.getByRole("option", { name: /Auditoria/ }).first()
      await cmd.waitFor()
      await s.shot(page, "command")
      await page.keyboard.press("Enter")
      await page.waitForURL(/\/settings\/audit/)
      await page.getByRole("heading", { name: "Auditoria", level: 1 }).waitFor()
    }
  )
}

async function step9(ctx: CalendarCtx) {
  const { page, baseUrl } = ctx
  await runStep(
    ctx.suite,
    "09-sidebar",
    "hide / show a calendar, solo with a double-click",
    [page],
    async (s) => {
      await gotoCalendar(page, baseUrl, q("week", "2026-12-07"))
      const labels = page.locator("[data-event-id]")
      const checkboxes = page
        .getByRole("region", { name: "Calendários" })
        .getByRole("checkbox")
      const initiallyHidden = await checkboxes.evaluateAll((els) =>
        els
          .filter((e) => e.getAttribute("aria-checked") === "false")
          .map((e) => e.getAttribute("aria-label") ?? "")
      )
      s.data("initiallyHidden", initiallyHidden)
      const countOf = (name: string) =>
        page.locator(`[data-event-id][aria-label*=", ${name}"]`).count()
      const total = await labels.count()
      const meetings = await countOf("Reuniões")
      s.ok(meetings > 0, "Reuniões events visible")
      s.data("month", { total, meetings })

      const box = page.getByRole("checkbox", { name: "Mostrar Reuniões" })
      await box.click()
      await until(
        "Reuniões hidden",
        async () => (await countOf("Reuniões")) === 0
      )
      s.ok(
        (await labels.count()) < total,
        "fewer events with the calendar hidden"
      )
      await s.shot(page, "hidden")
      await box.click()
      await until(
        "Reuniões shown again",
        async () => (await countOf("Reuniões")) === meetings
      )
      s.eq(await labels.count(), total, "all events back")

      // Solo: double-click the row of "Produto".
      await page
        .getByRole("list", { name: "Calendários do espaço" })
        .getByText("Produto", { exact: true })
        .dblclick()
      await until("solo on", async () => {
        const checked = await page
          .getByRole("checkbox", { checked: true })
          .filter({ hasText: "" })
          .count()
        return (
          (await page
            .getByRole("checkbox", { name: "Mostrar Produto" })
            .isChecked()) && checked >= 1
        )
      })
      await until("only Produto events", async () => {
        const n = await labels.count()
        return n > 0 && n === (await countOf("Produto"))
      })
      await until(
        "Geral unchecked in solo",
        async () =>
          !(await page
            .getByRole("checkbox", { name: "Mostrar Geral" })
            .isChecked())
      )
      s.data("soloEvents", await labels.count())
      await s.shot(page, "solo")
      await page
        .getByRole("list", { name: "Calendários do espaço" })
        .getByText("Produto", { exact: true })
        .dblclick()
      // "Mostrar todos" also shows the calendars that were hidden from the start.
      await until(
        "all calendars checked",
        async () =>
          (await page
            .getByRole("region", { name: "Calendários" })
            .getByRole("checkbox", { checked: false })
            .count()) === 0
      )
      await until(
        "all events back",
        async () => (await labels.count()) >= total
      )
      await sleep(500)
      s.data("afterSoloRestore", await labels.count())
      await until("Geral visible again", async () =>
        page.getByRole("checkbox", { name: "Mostrar Geral" }).isChecked()
      )
      // Leave the preferences as they were.
      for (const name of initiallyHidden)
        await page.getByRole("checkbox", { name }).click()
      await until(
        "preferences restored",
        async () => (await labels.count()) === total
      )
    }
  )
}

export async function runCalendarFlows(ctx: CalendarCtx) {
  await step1(ctx)
  await step2(ctx)
  await step3(ctx)
  await step4(ctx)
  await step5(ctx)
  await step6(ctx)
  await step7(ctx)
  await step8(ctx)
  await step9(ctx)
}

export type { Step }
