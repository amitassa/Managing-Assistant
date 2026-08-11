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
src/lib/constants.ts    -> ENTITY_TYPES / SCHEDULE_TYPES / SECTION_ROLES — the allowed values for the
                           string-typed "enum" columns (see below), used by both routes (validation)
                           and the frontend (selects).
src/lib/dbBootstrap.ts  -> ensureDatabaseReady(), called once from server.ts before app.listen() — see
                           the DB_MODE note below.
src/lib/password.ts     -> hashPassword/verifyPassword, scrypt via node:crypto. Stored format
                           "scrypt$N$r$p$<saltB64>$<hashB64>" is self-describing, so raising the cost
                           later is a code change with no migration and old hashes still verify.
src/lib/session.ts      -> HMAC-signed stateless session cookie. See the auth section below.
src/lib/adminBootstrap.ts -> ensureAdminUser(), called from server.ts right after
                             ensureDatabaseReady() — seeds the first admin from the env, once.
src/middleware/auth.ts  -> requireAuth (one query per request, loads user + all section grants into
                           req.auth), getAuth (fails closed), requireAdmin.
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
                            shape — components never call fetch() directly. web/src/user.tsx is the
                            app's only Context (see the auth section below); everything else is props.
```

## Authentication and section permissions

The app requires a login. **מדור is the organisational unit and it is modelled as `Section`** — there is
no such thing as a "קבוצה" in this product, and the pre-existing `ProjectEntity.entityType === "Dept"`
is a *different* concept (an outside department involved in a project), labelled **מחלקה** in the UI.

Three levels: `User.isAdmin` is global; `SectionMembership.role` is `Manager` or `Viewer` **per section**;
a new user starts with zero access anywhere. An admin creates sections and users and may appoint section
managers; a section manager edits everything inside their own section and may grant `Viewer` on it, but
**only an admin may appoint another Manager**. Every user, admin included, changes their own password
through `POST /api/auth/password`, which always acts on `getAuth(req).userId` and never on an id from the
body or URL.

**`System.sectionId` and `Team.sectionId` are both required, and `Project` deliberately has no
`sectionId`.** `Project.systemId` is required, so `Project → System → Section` is a total function and
every project, epic, schedule item, entity and deadline-history row inherits its section through that
arc. A `sectionId` on `Project` would be a second source of truth that *would* drift, because
`PUT /api/projects/:id` can move a project to another system. `Team` is flat and unrelated to `System`,
so it needs its own column. Cross-section links are rejected at the route layer (`POST /api/teams/:id/systems`
and `POST /api/projects/:projectId/entities` with `entityType: "Team"`) — SQLite cannot express that
constraint in the schema.

**Authorization is a per-route decision and is NEVER derived from the HTTP method.** `GET /api/projects/full`
and `GET /api/projects/:id` both *write* (they call `ensureUpcomingOccurrences*`), so anything that
inferred "GET is safe, non-GET needs edit rights" would either lock viewers out of the main screens or
grant them writes elsewhere. Each route names its own guard explicitly — `requireSectionView` or
`requireSectionEdit` from `src/services/authorization.service.ts`, one line right after the existing
`requireId`. A declarative route-policy table was considered and rejected: it would be a second source of
truth that drifts silently from the routers.

`authorization.service.ts` resolves any resource id to its section with a single `findFirst` from
`System` using nested `some` (which compiles to one `SELECT ... EXISTS`). Don't rewrite these as nested
downward `select`s — Prisma 5's default `relationLoadStrategy: "query"` would turn a four-level chain into
four sequential round trips. Contract details worth preserving: **an id that does not exist returns 404
with the resource's own Hebrew message** (not 403), and **a real resource in another section returns 403**
(not a disguised 404). List endpoints filter rather than refuse — `visibleSectionIds(auth)` returns `null`
for an admin, otherwise the user's section ids, and a brand-new viewer's `[]` correctly yields zero rows.

**Sessions are stateless and there is no `Session` table.** The cookie carries only `userId` plus an
expiry, HMAC-signed with `SESSION_SECRET`; `requireAuth` re-reads the user and their grants from the DB on
every request, which is what makes revoking a grant, demoting a manager or deleting a user take effect
immediately. Accepted consequences, all deliberate: a stolen cookie stays valid until it expires and
cannot be killed individually; changing a password does not end other sessions (the minimal fix, if that
ever matters, is a `passwordChangedAt` column compared against the token's issue time); and rotating
`SESSION_SECRET` logs everyone out at once, which is the intended "log everybody out" button. The cookie
is `HttpOnly; SameSite=Strict; Path=/` and **has no `Secure` flag on purpose** — the app is served over
`http://localhost`, where `Secure` would make the browser silently drop it and logins would appear to
succeed without persisting. `SameSite=Strict` on a same-origin app *is* the CSRF defence; there is no CSRF
token and no `cookie-parser`.

**The admin is an ordinary `User` row, not an identity that lives in `.env`.** `ensureAdminUser()` checks
the DB for an existing admin *before* reading any environment variable, so `ADMIN_PASSWORD` can be deleted
from `.env` after the first boot and the server still starts. It never overwrites an existing password
from the env — otherwise an admin who changed their password would have it reverted on every restart. If
there is no admin and the variables are missing, the server exits loudly rather than starting in a state
nobody can log into. It is not in `seed.ts` because seeding only runs under `DB_MODE=local` when the
SQLite file is entirely absent.

Environment variables (`.env.example`): `SESSION_SECRET` is **required** — `src/lib/session.ts` throws at
import time if it is missing, which surfaces before `app.listen()`. `ADMIN_USERNAME` and `ADMIN_PASSWORD`
are needed only for the very first boot.

`POST /api/admin/reset` clears working data only — projects and everything under them, plus systems and
teams — and must **never** touch `User`, `Section` or `SectionMembership`: that would end the caller's own
session mid-request, and since `ensureAdminUser()` only runs at boot, recovery would need a server restart.
Its confirmation is the typed Hebrew word `"אפס"` rather than a boolean, so a stray `true` is not one
keystroke from wiping the database.

On the frontend, `web/src/user.tsx` is the app's only React Context (`UserProvider`/`useUser`) — justified
because the read-only decision is **per object, not global**: one screen can list rows from a section the
user manages beside rows from one they only view, so a single `canEdit` prop would be wrong.
`canEditSection(user, sectionId)` in `web/src/lib/derived.ts` is the one place that decision is made.
Mutation controls are **hidden, not disabled** — a dead grey button with no tooltip is worse than no
button — with one deliberate exception: in the invite table the checkbox column *is* the status display,
so a viewer gets a status pill in its place rather than an empty cell. `web/src/api.ts` throws
`UnauthorizedError` on a 401 so `App` can return to the login screen instead of rendering "נדרשת התחברות"
as an inline error.

**Deliberately not built** (don't add these without a new reason): a `Session` table, JWT/refresh tokens,
a CSRF token, a declarative `ROUTE_POLICY` table, rate limiting or account lockout (air-gapped, a handful
of users), password reset by email (there is no network — an admin resets), a generic
`Permission(subject, action, resource)` table, denormalising `sectionId` downward onto
`Project`/`Epic`/`ScheduleItem`, React Router or a state library, rolling expiry, the `Secure` flag, and a
real `Dept` model.

**Data model** (see `prisma/schema.prisma` for full fields):
`Section` 1—N `System` and 1—N `Team` (both `sectionId`s required), `Section` N—N `User` through
`SectionMembership` (unique on `[userId, sectionId]`, cascading from both sides),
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

SQLite has no native Prisma enum support, so `ProjectEntity.entityType` (`Team`/`Dept`/`Client`),
`ScheduleItem.scheduleType` (`OneTime`/`Recurring`) and `SectionMembership.role` (`Manager`/`Viewer`) are
plain `String` columns, not Prisma enums — the allowed values live in `src/lib/constants.ts` and are
validated at the route layer (`requireOneOf`), not the schema.

**A migration that adds a required column to a populated table needs hand-editing before it is applied.**
Prisma generates the `RedefineTables` block by copying only the *old* column list, so its
`INSERT INTO "new_X" (...) SELECT ... FROM "X"` silently omits the new NOT NULL column and the migration
fails (or, on an empty table, appears to work — see
`prisma/migrations/20260808123546_add_systems/migration.sql`, which got away with it). The
`add_sections_and_users` migration is edited by hand for exactly this: it inserts a default section
guarded by `WHERE EXISTS` (so a fresh DB doesn't collide with the seed) and backfills `, 1` into both
`SELECT`s. Generate with `--create-only`, edit, then apply — and commit the edited SQL, because
`ensureDatabaseReady()` runs `migrate deploy`, which replays these files verbatim. The manual edit *is*
the production path, not a local convenience.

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
test/lib/                -> pure validator/password/session unit tests
test/services/            -> occurrence/deadline/capacity service tests (the bulk of the logic)
test/routes/api.test.ts  -> REST contract tests through the real HTTP stack
test/routes/auth.test.ts, sections.test.ts, users.test.ts, admin.test.ts -> the auth feature's
                            own route suites — login/session, section CRUD + membership grants
                            (including GET .../candidates), admin user management, the data-reset
                            endpoint
test/routes/authorization.test.ts -> cross-cutting: every route requires a session, list
                            endpoints filter by visible sections, a viewer gets 403 on mutation
                            but 200 (with real occurrence generation) on GET /api/projects/full
                            and /:id, cross-section access 403s, a missing id still 404s
```

**The whole API sits behind `requireAuth`, so every route test needs a session — `test/helpers/server.ts`
provides `loginAs()` (returns a cookie without installing it, for tests that impersonate several users
side by side) and `setDefaultCookie()` (installs one so ordinary tests don't each need a `Cookie` header).**
An explicit `Cookie` header on an individual call always wins over the default. `test/helpers/db.ts`'s
`resetDb()` deliberately preserves `User`/`Section`/`SectionMembership` between tests — only
`resetAuthTables()` wipes those too — because re-seeding a user and re-logging-in on every `beforeEach`
would add `scrypt`'s ~80ms roughly 120 times to the run. Module-level mutable state in the server helper
(the stashed default cookie) is normally a smell; it is safe only because `npm test` already runs
`--test-concurrency=1`.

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
narrow by deliberate scope decision — `web/test/api.test.ts` (`computeCapacity`, plus the
`UnauthorizedError` mapping) and `web/test/derived.test.ts` (`canEditSection`) — and component-level
tests are explicitly deferred, with **one exception: `web/test/LoginScreen.test.tsx`**, kept because it
is the only screen whose breakage locks every user out of the entire app with no way in from the UI. It
uses `fireEvent`, not `@testing-library/user-event` — two fields and a click didn't justify a new
dependency.

**Any test that claims to guard a specific regression should be proven non-vacuous**: temporarily
revert the fix, confirm that exact test fails (and ideally only that test), then restore. This
project's test suite was built by doing that for every non-obvious fix — see the commit history
on `test/testing-strategy` for the pattern.
