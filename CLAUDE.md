# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A local, air-gapped (no external network calls) web app for a tech group lead to manage work plans, projects,
and time/capacity — replacing manual tracking. No integration with Outlook or any external system; all data is
entered manually. Designed to start on SQLite and later move to a Kubernetes-hosted API with a managed Postgres
(swap the `datasource provider` in `prisma/schema.prisma` — that's the only schema change needed).

**Language convention:** all code (models, variables, endpoints, file names) is in English. All user-facing
content — API error messages, validation messages, logs, seed data — is in Hebrew.

## Commands

Backend (repo root):

```bash
npm run dev              # start the API with hot reload (tsx watch), port 3000
npm run build             # compile TypeScript to dist/
npm start                 # run the compiled server (dist/server.js)

npx prisma migrate dev    # create/apply a migration from schema.prisma changes
npx prisma migrate reset  # drop the local DB, reapply migrations, and reseed
npx prisma db seed        # (re)run prisma/seed.ts against the current DB
npx prisma studio         # browse/edit the local SQLite DB in a GUI
npx tsc --noEmit          # type-check without emitting
npm test                  # backend tests — see Testing below
```

Frontend (`web/`):

```bash
npm run dev    # Vite dev server, port 5173, proxies /api/* to localhost:3000 (see web/vite.config.ts)
npm run build   # tsc -b && vite build -> web/dist (served by the Express server when present)
npm test        # frontend tests — see Testing below
```

For local dev, run both `npm run dev` commands in parallel (root + `web/`) and use http://localhost:5173.

## Architecture

Layered backend + a separate React/Vite frontend with no shared build step:

```
prisma/schema.prisma   -> data model + SQLite datasource
prisma/seed.ts          -> Hebrew mock data for local dev
src/lib/prisma.ts       -> shared PrismaClient singleton (import this, don't `new PrismaClient()` elsewhere)
src/lib/errors.ts       -> AppError(message, statusCode) — the only error type routes/services should throw
                           for expected failures; server.ts's error-handling middleware maps it to a JSON
                           response, anything else becomes a generic 500.
src/lib/validate.ts     -> requireString/requireOneOf/requirePositiveInt/requireDate/requireId — shared
                           request-body validators, all throwing Hebrew AppErrors on bad input.
src/lib/constants.ts    -> ENTITY_TYPES / SCHEDULE_TYPES — the allowed values for the string-typed "enum"
                           columns (see below), used by both routes (validation) and the frontend (selects).
src/lib/dbBootstrap.ts  -> ensureDatabaseReady(), called once from server.ts before app.listen() — see
                           the DB_MODE note below.
src/services/*.service.ts -> business logic, one module per domain concern
src/routes/*.routes.ts   -> Express routers, one per resource; nested resources (entities/epics/schedule
                            items) take their parent id from the URL and are mounted twice in api.router.ts
                            — once nested under the parent for POST, once flat (e.g. `/api/epics`) for
                            DELETE by id. Route handlers stay thin: validate with lib/validate, call
                            prisma or a service, return JSON.
src/routes/api.router.ts -> mounts all resource routers under /api; nested routes must be registered
                            before their flatter parent route (see file) or Express matches the wrong one.
src/app.ts               -> the Express app itself (no listener): JSON body parsing, /health, /api
                            mounted with an explicit `Content-Type: application/json; charset=utf-8`
                            header, then (if `web/dist` exists) static-serves the built frontend with
                            an SPA catch-all, then the error-handling middleware. Exported unbound so
                            tests can attach it to an ephemeral port (see Testing below).
src/server.ts            -> imports app, calls ensureDatabaseReady() then app.listen(), handles SIGINT.
                            Nothing else — keep it that way so app.ts stays testable without starting
                            a real server.
web/                      -> React + Vite + TypeScript, no router library (single App.tsx holds
                            list-vs-detail state). web/src/api.ts is the one place that knows the REST
                            shape — components never call fetch() directly.
```

**Data model** (see `prisma/schema.prisma` for full fields):
`System` 1—N `Project` (every project belongs to exactly one system; `systemId` is required), `Project` 1—N
`ProjectEntity` (teams/depts/clients involved — `entityType` distinguishes "involved" Team/Dept from Client,
and the UI renders them as two separate sections/lists, not one), `Project` 1—N `Epic`, `Epic` 1—N
`ScheduleItem`, `Project` 1—N `DeadlineHistory` (audit trail of deadline changes).

`ScheduleItem.isInvited` is the single "has this actually been scheduled/convened" flag, and it applies the
same way to both types — Outlook-style: scheduling a Recurring series once covers every occurrence, there's no
per-date status to toggle. `ScheduleItem` 1—N `ScheduleOccurrence` (`occurrenceDate` only, no status field) is
just a plain list of dates for Recurring items. Don't add a status field back onto `ScheduleOccurrence` or a
manual "add a date" UI/route — both were tried and explicitly rejected in favor of full automation (see next).

**Recurring occurrences are fully system-managed, never user-entered.** `occurrence.service.ts`'s
`ensureUpcomingOccurrences(scheduleItemId)` tops a series up to `UPCOMING_OCCURRENCES_COUNT` (4) future dates,
generated forward from the latest known occurrence using `recurrenceRule` (`WEEKLY`/`DAILY`/`BIWEEKLY`/`MONTHLY`,
default `WEEKLY`); it's a no-op for OneTime items, ended series, or series that already have enough occurrences
ahead. It's called (a) right after creating a Recurring `ScheduleItem`, and (b) for every Recurring item under a
project on every `GET /api/projects/:id` — that second call is what keeps the "4 ahead" window current as real
time passes, since nothing else re-runs it on a schedule (no cron — this is a locally-run tool, top-up-on-read is
enough). Past occurrences are never deleted; they're the item's history.

`ScheduleItem.isEnded` (Recurring only, in practice) marks a series as stopped: `cancelFutureOccurrences`
deletes its not-yet-occurred `ScheduleOccurrence` rows (past ones stay), and `ensureUpcomingOccurrences` skips
it going forward. Un-ending it re-runs `ensureUpcomingOccurrences` to regenerate the future window. Ended items
are excluded from `capacity.service.ts`'s weekly-hours math and sorted to the bottom of the UI table.

SQLite has no native Prisma enum support, so `ProjectEntity.entityType` (`Team`/`Dept`/`Client`) and
`ScheduleItem.scheduleType` (`OneTime`/`Recurring`) are plain `String` columns, not Prisma enums — the allowed
values live in `src/lib/constants.ts` and are validated at the route layer (`requireOneOf`), not the schema.

**The `DB_MODE` env var (`local` default, or `managed`) controls what `ensureDatabaseReady()` does on
boot.** `local` auto-creates and seeds a missing SQLite file so a fresh clone works with just `npm run dev`
(scope is narrow — it only acts when the DB file is entirely missing; an existing-but-outdated DB is still a
manual `npx prisma migrate dev`). `managed` only runs migrations against an already-provisioned database and
never seeds, matching how a real managed/Kubernetes environment provisions the DB externally.

**`DB_MODE=managed` is not plug-and-play — do not point it at a real Postgres/MSSQL `DATABASE_URL`
expecting it to work.** Both modes still run against the same SQLite datasource today; flipping the flag
alone will fail against another engine, for two concrete reasons: (1) the generated Prisma Client is compiled
for whatever `datasource provider` is written in `schema.prisma` (currently `"sqlite"`) — that field is a
literal string, not env-driven, so the client itself can't speak Postgres/MSSQL without being regenerated
against a different schema; (2) the committed migration SQL is SQLite-specific (e.g. `AUTOINCREMENT`,
`DATETIME`), which isn't valid syntax on Postgres/MSSQL. Actually reaching a managed engine needs either the
one-time manual cutover already described above (swap the provider, `prisma generate`, and a fresh
provider-specific migration history — SQLite support is then dropped), or, if both need to keep working side
by side, a second schema file + generated client + a client-selection layer kept in sync by hand (Prisma has
no single-schema multi-provider support) — a real, currently-undesigned feature, not a config flag away.

Deletes on `/api/epics/:id`, `/api/entities/:id`, `/api/schedule-items/:id` catch Prisma's `P2025` (record not
found) and rethrow as a Hebrew 404 `AppError` — follow that pattern for any new delete route rather than
letting Prisma's raw error reach the client.

**Deadline changes are never a plain update.** `deadline.service.ts`'s `updateProjectDeadline` wraps the
`Project.currentDeadline` update and the corresponding `DeadlineHistory` insert in one `prisma.$transaction`,
so the audit trail can never drift from the current value. Any new code path that changes a deadline must go
through this service, not a direct `prisma.project.update`.

**Capacity/BI math only counts active `Recurring` schedule items.** `capacity.service.ts` computes weekly hours
per epic/project from `ScheduleItem.durationMinutes` where `scheduleType === "Recurring" && !isEnded`; `OneTime`
items are one-off and ended series no longer meet, so both are intentionally excluded.

## Testing

Backend (`test/`, run via `npm test` at the repo root):

```
test/helpers/db.ts      -> real SQLite test DB (prisma/test.db, gitignored) + fixture builders.
                           Deliberately not mocked — the ScheduleOccurrence unique constraint,
                           P2003 FK mapping, and orderBy behavior only exist at the DB layer.
test/helpers/server.ts   -> binds src/app.ts to an ephemeral port; route tests use native fetch,
                            not supertest.
test/lib/                -> pure validator unit tests
test/services/            -> occurrence/deadline/capacity service tests (the bulk of the logic)
test/routes/api.test.ts  -> REST contract tests through the real HTTP stack
```

Runs on `tsx --test` (`tsx` is already a devDependency), not bare `node --test` — Node's native
runner can't resolve this project's Prisma/Express module interop; `tsx --test` can. The npm
script also passes `--test-concurrency=1`: Node's runner parallelizes different test *files* by
default, and every file's `prisma` client points at the same `test.db`, so one file's
`beforeEach` reset was truncating tables mid-use by another file — surfaced as flaky FK
violations. Serial execution fixed it.

Frontend (`web/test/`, run via `npm test` inside `web/`): vitest + `@testing-library/react` +
jsdom (`web/vitest.config.ts`, `web/test/setup.ts`) — the one place new devDependencies were
accepted, since component tests need a DOM and JSX transform the backend setup doesn't provide.
JSX test files must be named `.tsx`, not `.ts`, or they fail to parse. Coverage here is
currently narrow by deliberate scope decision (`web/test/api.test.ts` tests `computeCapacity`
only) — component-level tests were explicitly deferred, not forgotten.

**Any test that claims to guard a specific regression should be proven non-vacuous**: temporarily
revert the fix, confirm that exact test fails (and ideally only that test), then restore. This
project's test suite was built by doing that for every non-obvious fix — see the commit history
on `test/testing-strategy` for the pattern.
