# Perf harness

Seeds a heavy, deterministic dataset into its own database (`calendar_perf`,
never `calendar`) and benchmarks the API against it. Run from `apps/api`.

```sh
bun run perf:seed                                   # ~1 min: drop/create calendar_perf, migrate, inflate, VACUUM ANALYZE
bun run perf:bench --label baseline                 # starts the API itself on :3100, writes ../../perf-results/baseline.json
bun run perf:bench --label after-fix --iterations 60
```

Bench options: `--iterations N` (default 60, after 5 warmup), `--writes N`
(default 25 update/create/delete cycles), `--only <text>` (endpoint name
filter), `--skip-queries`, `--skip-concurrency`. Compare two runs by diffing
the JSON files in `perf-results/` (git-ignored).

## What is seeded

Main space `Perf` (slug `perf`): 81 users (`owner@perf.local`,
`member@perf.local`, `intern@perf.local` + 78 more), roles owner/admin/member
plus a restricted "Estagiario" role (4 shared calendars, 2 write + 2 read, plus
holidays read), 30 calendars (20 shared, 9 private, 1 holidays), ~400k single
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
