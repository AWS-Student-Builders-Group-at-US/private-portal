# Google Meet + invitations for group meetings

Locator: `odd/tasks/meet-reuniones-grupo.md` · Engram mirror: `odd/meet-reuniones-grupo/tasks` (pending,
written by the parent).

## Objective

When a member creates a group meeting (`calendar_entries.is_group_meeting = true`), the server creates a
Google Calendar event with a Meet link in the common account's primary calendar and invites every portal
member. Edits update the event; deleting the entry or turning the flag off cancels it.

## Decisions (user)

- Organizer: the common account (`GMAIL_USER`). Attendees: every email in `public.members`, minus the
  common account itself. `sendUpdates=all`.
- Auth: OAuth 2.0 refresh token for the common account, scope `calendar.events`. Env vars
  `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_CALENDAR_REFRESH_TOKEN` (server-only).
- Plain `fetch` (same approach as `src/features/drive`), no `googleapis` dependency.
- Missing env vars: silent no-op. Google call fails: entry still saved, error logged server-side, non-blocking
  warning in the UI. Tokens never reach the client.

## Route declaration

Single inline writer (sub-session): files are tightly coupled and small; no extra delegation.

## Tasks

- [x] M1 Migration: `meet_url`, `google_event_id` on `calendar_entries`; `list_calendar_entries()` exposes `meet_url`.
- [x] M2 Pure logic + tests: config reader, attendees, event payload, sync decision, Google REST client (mocked fetch).
- [x] M3 Server orchestration (`sync.ts`) wired into create/update/delete actions; warning state in the form.
- [x] M4 UI (Meet link in group meetings list) + iCal (URL/description) + tests.
- [x] M5 Setup script `scripts/google-calendar-auth.mjs`, `env.example`, README section, admin.ts list. Pending for the user: add the Google Calendar lines to the AGENTS.md security rules (edit was blocked in this session).

## Acceptance criteria

Feature is inert without env vars; migration is backward compatible; Meet link shown in the list and the iCal
feed; lint, tests and typecheck pass; no live Google calls were made (no credentials in this session).

## Checks

`npm run lint`, `npm test`, `npx tsc --noEmit` (after `npx next typegen`).

## Progress

Branch `feat/meet-reuniones-grupo` (cut from `fix/calendario-equipo-bloques`).
