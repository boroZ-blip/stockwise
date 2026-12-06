# POS-2 Rehearsal Environment Discovery — **NO FREE-TIER REHEARSAL CAPACITY FOUND**

Read-only discovery. **No project was created, no project or resource was modified, no credentials were printed, and the active Stockwise project remains untouched.**

## 1. Accessible organizations

Exactly **one** organization is accessible to the authenticated CLI user:

| ID | Name |
|---|---|
| `alqjvzjoijoivswzlllm` | Dashboard DataBase |

(`supabase orgs list` — one row. There is no second organization to host the disposable project.)

## 2. Authenticated user and permissions

- CLI user ID: `94baa0dd-d692-4dd9-8da2-6d11a3cddf32`
- Username: `boroZ-blip`
- Roles on the org: the user is owner/administrator (evidenced by the earlier create attempt reaching the entitlement check rather than a permissions error — the refusal was *"reached their maximum limits for the number of active free projects … (2 project limit)"*, code `entitlement_required`).
- CLI profile: only the default `supabase` profile exists; no second login/profile is available locally. Login state was not changed during this task.

## 3. Project counts and limits

Organization `alqjvzjoijoivswzlllm` projects (via `supabase projects list --output-format json`):

| Ref | Name | Region | Status | Created |
|---|---|---|---|---|
| `rrqnmuynchamexhnvgkz` | StudyBud | ap-southeast-2 (Sydney) | INACTIVE | 2026-09-07 |
| `claeepcfpnmtxgfrgjuv` | Dashboard Project | ap-northeast-1 (Tokyo) | ACTIVE_HEALTHY | 2026-09-04 |
| `jeqjkmeqailzmqngqqln` | Stockwise (older) | ap-southeast-1 (Singapore) | INACTIVE | 2026-12-04 |
| `tvrvduanettzwuqgttoo` | stockwise (active) | ap-southeast-1 (Singapore) | ACTIVE_HEALTHY | 2026-12-04 |

- **Free-tier limit:** 2 projects (per the entitlement error returned by Supabase on the earlier creation attempt; the CLI does not expose a separate plan/limit endpoint — `supabase orgs` offers only `list`).
- **Current count:** 4 projects — already over the limit of 2, including 2 INACTIVE (paused) ones, which evidently still count.
- **Headroom:** none. Creating a fifth project in this org is refused. Singapore region (`ap-southeast-1`) is available and already used by the active project, but the limit binds before region choice matters.

## 4. Organizations with Free-tier headroom

**None.** There is only one accessible organization, and it is at/above the limit.

## 5. Organizations that cannot host the rehearsal

- `alqjvzjoijoivswzlllm` ("Dashboard DataBase") — 4 existing projects vs Free limit of 2. **Cannot host** a new project without an upgrade or removing/pausing existing projects counting toward the limit.

No per-project usage or dependency assessment is offered for the other projects: the brief forbids assuming a project is unused from name/date, and no pausing/deleting is recommended here. (For the record: StudyBud and the older Stockwise are INACTIVE, Dashboard Project and `tvrvduanettzwuqgttoo` are ACTIVE_HEALTHY — status observed read-only, not interpreted as usage evidence.)

## 6. CLI / account limitations

- `supabase orgs` exposes only `list`; the CLI does not report the organization's plan tier or remaining project entitlement directly — the limit surfaces only as the creation-time entitlement error (observed in `POS_2_DATABASE_REHEARSAL_REPORT.md`).
- Only one CLI profile/login is available locally; no other account was discoverable.
- Project branches would also count against project limits and therefore do not help.

## 7. Recommended organization for the disposable project

**None available under current constraints.** The only accessible organization cannot host it without: (a) a paid upgrade, (b) pausing/deleting an existing project to free capacity, or (c) a different Supabase account/organization (which would require the owner to provide credentials and add it to the CLI — a login change not authorized in this task).

## 8. Confirmation that nothing was modified

This discovery task used only read-only CLI commands: `supabase orgs list`, `supabase projects list` (text + JSON), `supabase whoami`, and `--help` inspections. **No project was created, paused, resumed, deleted, reset, transferred, or modified; no migration was applied; no settings or records changed; no login state changed.** No credentials, tokens, passwords, or API keys were printed or persisted (the earlier rehearsal-attempt DB password was never written to disk).

## 9. Confirmation that the active project is untouched

The active Stockwise project — `stockwise`, ref `tvrvduanettzwuqgttoo`, org `alqjvzjoijoivswzlllm`, Singapore — was listed for inventory purposes only (status: ACTIVE_HEALTHY, as before). It was **not connected for writing, no migration was applied to it, and no settings or records were changed.** All four projects in the organization are in the same state as recorded at the start of the rehearsal task.

**Repository preservation:** branch `phase-1.5-final-review`, HEAD `c3b0f33`, working tree unchanged (35 entries) apart from reports inside `implementation-planning/phase-2/`; no source, migration, test, design, or environment file was modified; nothing committed or pushed.

**STOP — awaiting owner authorization before creating the rehearsal project.**
