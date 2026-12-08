# Perf harness

Seeds a heavy, deterministic dataset into its own database (`calendar_perf`,
never `calendar`) and benchmarks the API against it. Run from `apps/api`.
Set `PERF_DB=<name>` on any perf command to use another database name (for
example `PERF_DB=calendar_perf2 bun run perf:seed`); every tool, and the API
process each one starts, follows it.

```sh
bun run perf:seed                                   # ~1 min: drop/create calendar_perf, migrate, inflate, VACUUM ANALYZE
bun run perf:bench --label baseline                 # starts the API itself on :3100, writes ../../perf-results/baseline.json
bun run perf:bench --label after-fix --iterations 60
bun run perf:bench --label x --root /tmp/other-checkout   # bench another checkout's API

# Quick loop (~15 s seed, ~15 s bench): a tenth of the history, same density
# around today, so the screens look the same.
bun run perf:seed --scale 0.1
bun run perf:bench --label quick --skip-concurrency --skip-queries --iterations 40 --writes 3
```

Bench options: `--iterations N` (default 60, after 5 warmup), `--writes N`
(default 25 update/create/delete cycles), `--only <text>` (endpoint name
filter), `--skip-queries`, `--skip-concurrency`. Compare two runs by diffing
the JSON files in `perf-results/` (git-ignored).

## What is seeded

Main space `Perf` (slug `perf`): 81 users (`owner@perf.local`,
`member@perf.local`, `intern@perf.local` + 78 more), per-member access
(`member_access`): the owner and most members have no row ("Basico"), 10
members hold "Acesso total", and `intern@perf.local` is restricted to 4 shared
calendars (2 write + 2 read, plus holidays read), 30 calendars (20 shared, 9 private, 1 holidays), ~400k single
events (2022-2027, dense around 2026-12-07), 3,000 series, 10,000 overrides,
~600k `event_activity`, ~300k `audit_log` (+ snapshots) and hidden-calendar
preferences. Two more spaces hold ~20k events each; the owner is in all three.

## How a request is authenticated

`session.ts` inserts a `sessions` row (active space = Perf) and builds the
cookie `better-auth.session_token=<token>.<base64 HMAC-SHA256(token, BETTER_AUTH_SECRET)>`
(URL-encoded), the same as better-call's `signCookieValue`. Requests also send
`x-space-id` like the web app.

## Methods and caveats

- Latency: sequential keep-alive requests with a browser-like
  `Accept-Encoding` (the server brotli/gzips JSON bodies of 1 KB or more), so
  compression cost is included; "identity" rows isolate it. Sizes are the
  bytes on the wire for identity, br and gzip.
- Very slow endpoints (first request > 1 s / > 5 s) are sampled 10 / 5 times
  instead of N.
- Writes are limited by the app to 120 per minute per user; the bench waits
  out a 429 if it happens. Updates are done as the owner, create+delete as the
  member. The updated event's title is restored at the end.
- SQL statements per request (pass 2): `pg_stat_statements` is not preloaded
  on this Postgres, so a second API instance talks to Postgres through a tiny
  counting TCP proxy that parses the wire protocol (`Parse`/`Bind`/`Query`
  messages). It counts executed statements, BEGIN/COMMIT reported apart, and
  keeps the most frequent statement texts in the JSON (`topQueries`).
- RSS is sampled with `ps` of the API process (start, after the run, peak).
- Re-run `perf:seed` to reset the data after benchmarking (writes leave
  history rows behind).

## Snapshot (data correctness) and browser (UX) tools

Both take `--root <repo>` (default: this checkout) and `--port` (default 3200).
They start that checkout's API (`bun --env-file=<root>/.env src/index.ts`) on
`calendar_perf`; `perf:browser` also serves `<root>/apps/web/dist` (build the web
app first) and logs in as `owner@perf.local` with a signed session cookie.
`bun install` once for `playwright-core` (devDependency); the browser is the
Chromium already in `~/Library/Caches/ms-playwright` (or `--executable <path>`).

```sh
bun run perf:snapshot --root /tmp/mc-baseline --label baseline   # GETs only, ~3.5 min on the old code
bun run perf:snapshot --label after                              # this checkout
bun run perf:compare baseline after                              # exit 1 on any diff
bun run perf:browser --root /tmp/mc-baseline --label baseline    # perf-results/browser-baseline.json + table
bun run perf:browser --label after --runs 5 --profiles normal,cpu4x,net,net-cpu4x
bun run perf:browser --label after-prof --profile-cpu           # CPU profile of one cold load
```

- **Snapshot** writes `perf-results/snapshots/<label>/<user>.<name>.json` for
  owner, member and intern: 8 weekly windows from 2026-11-16, month grids
  (Nov 2026 - Feb 2027, Monday-start 6 weeks), a day, three past windows,
  10 searches (default limit and 200), calendars, spaces/current, members,
  3 audit pages (cursor followed), activity of 4 events, plus
  `manifest.json` (status code, item count, hash per file). Object keys are
  sorted, array order is kept as returned. 403 (member/intern audit) and
  404 (events a restricted user cannot see) are part of the golden data.
  The API's JS clock is frozen (`--now`, default `2026-12-07T15:00:00Z`) and the
  idle timeout is raised through `serve-long-idle.ts` (the old search takes over
  10 s), for every root alike, so runs are comparable on any day.
- **Browser** per profile (`normal`, `cpu4x` = CDP `Emulation.setCPUThrottlingRate`)
  and run (fresh context): cold load (cache disabled), warm load (cache primed,
  then reloaded), then on the warm page: Ctrl+K search for "reunião", event
  peek x3, next week x10, switch to month, next month x5. Reports median and p90
  of: time to first event (a week block `[data-event-id]`, or a month card
  `[data-event-key]` when the page has no week blocks), FCP, LCP, JS transferred and
  decoded, requests, JS requests, long tasks, JS heap, plus console errors, page
  errors, failed requests and 4xx/5xx. Options: `--runs`, `--profiles`,
  `--only cold,warm,interact`, `--headed`, `--settle <ms>`. Wall-clock numbers:
  run on a quiet machine.
- **Profiles** combine with a dash: `normal`, `cpu4x` (any `cpu<N>x`), `net`
  (CDP `Network.emulateNetworkConditions`: 100 ms RTT, 10 Mbps down, 5 Mbps up)
  and `net-cpu4x`. Real users reach the server over the internet, so use `net`
  to see waterfalls and bytes that localhost hides. Cold loads have the cache
  disabled.
- **`--h2`** puts a local TLS + HTTP/2 reverse proxy (`h2-proxy.ts`, on
  `--port` + 1, self-signed certificate made with `openssl` at runtime, streamed
  bodies, headers passed through) in front of the API and browses through it
  with `ignoreHTTPSErrors`, like production behind Traefik. Without it the local
  server is HTTP/1.1, where many small chunks queue behind 6 connections and
  request COUNT dominates; with it, waterfall DEPTH and bytes are what show.
  Report both. `--waterfall` prints every request of each cold load (start-end
  ms, KB, type, URL) to see what competes with the first event.
- **Critical path metrics** (per load, from CDP `Network.*` events): JS bytes
  (encoded, headers included) and JS request count that STARTED before the first
  event was visible ("critical JS", next to the existing totals), requests
  started before the first event, all bytes transferred, when the HTML arrived,
  when the last critical JS request started and finished, when the first
  `/api/spaces/events` request started and finished, and the waterfall depth
  (longest initiator chain: document -> script -> imported chunk -> fetch;
  approximate, since the initiator is the script that called `import`/`fetch`).
  Request start is when the browser queued it, so with HTTP/1.1 (the local
  server) many small chunks queue behind 6 connections: compare "last critical
  JS request started" with "last critical JS received". Also the main-thread
  time up to the first event (`Performance.getMetrics`: script, layout, style
  recalc, all tasks) and the DOM size after load (all nodes, nodes in `<main>`,
  `[data-event-id]` blocks and `[data-event-key]` month cards).
- **`--profile-cpu`**: records ONE cold load at cpu4x (no network throttle) with
  the V8 sampling profiler (100 us) until the first event is visible, writes
  `perf-results/cpu-<label>.cpuprofile` (load it in DevTools > Performance or
  speedscope), and prints the top 25 self-time functions with script and line,
  self time by script, and the DOM counts. Function names and locations are
  mapped through `<root>/apps/web/dist/assets/*.map` when present; the normal
  build has none, so build with `cd <root>/apps/web && bunx vite build
  --sourcemap hidden` (identical code, no `sourceMappingURL` comment). Without
  maps it still prints the minified name and `bundle.js:line:col`. A function
  called `visible` with no URL is this tool's own probe: it reads layout, so the
  first forced layout of the page is attributed to it (that is real layout work,
  not probe overhead).

- **`--guest`** measures a logged-out page (`--guest --path /`, `--guest --path
  /sign-in`; the default path becomes `/`). No session cookie is added, so the
  page does not redirect to `/calendar`. There is no first event, so a page is
  ready when it has loaded and has an LCP entry (then `--settle` ms more), and
  the "before first event" numbers (critical JS, requests started before, long
  tasks before) are taken against LCP and labelled "before LCP"; the
  main-thread totals are sampled when the page is ready (load + an LCP entry,
  possibly later than LCP) and labelled "by ready". Calendar-only rows (first event visible, events
  request timings, event blocks) are omitted. `interact` is skipped with a
  note. `--waterfall` prints the requests that started up to LCP + settle and
  `--profile-cpu` stops when the page is ready.

## End-to-end regression suite (`perf:e2e`)

Playwright (headless Chromium) flows that check UI, UX and data of a checkout
against a clean baseline. Use a database of its own, never `calendar` or
`calendar_perf`, and reseed before EACH run so every run starts identical:

```sh
export PERF_DB=calendar_perf_e2e
bun run perf:seed --scale 0.1
bun run perf:e2e --root /tmp/mc-base --label main-a     # port 3500, build <root>/apps/web first
bun run perf:seed --scale 0.1
bun run perf:e2e --root . --label branch
bun run perf:e2e-compare main-a branch                  # exit 1 on a diff
```

- `--only 04,11d` runs the steps whose id starts with one of the prefixes.
- Steps (desktop 1440x900, phone 390x844 for 14): 01 views/nav/today/mini-month,
  02 create by drag, 03 edit + history, 04 drag + resize, 05 delete + undo,
  06 recurring scopes, 07 context menu + duplicate, 08 palette, 09 sidebar
  hide/solo, 10 export PDF/Excel, 11a-f settings (space, members access,
  invitations, audit, import, account), 12 space switcher, 13 restricted intern,
  14 phone. Light theme, `Date` fixed at 2026-12-07T15:00-03:00, reduced motion.
- Output: `perf-results/e2e/<label>/results.json` (per step status, console /
  page errors, failed requests, undeclared 4xx, observed `data`) and
  `<step>[--name].png`.
- Compare decodes both PNGs on a canvas in Chromium (no dependency), reports
  the % of differing pixels per screenshot (flag > 0.1%, `--tolerance` per
  channel, default 3), writes diff images to `perf-results/e2e/diff-<A>-<B>/`
  and diffs each step's observed `data`.
- The baseline must be the branch's merge base (`git archive main | tar -x -C
  <dir>`, copy `.env`, `bun install`, build web), not an older checkout.
