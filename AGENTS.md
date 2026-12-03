# AGENTS.md: CareTracker

Instructions and context for AI coding agents working on this repository.
Source of truth: *CareTracker System Architecture and Requirements Document (SARD) v1.2*, Team Code2Care, Oct 2, 2026. If this file and the SARD disagree, **stop and ask**; do not guess.

---

## 1. Project overview

**CareTracker** is a browser-based client and attorney monitoring system for **HLT Psychological Services** (Mandaluyong City, Philippines). It replaces index cards and a logbook with digital records of clients, attorneys, appointments and deadlines.

- **Users:** `Admin` (owner and chief members), `Secretary` (daily operations and task assignee), and `Staff` (psychometricians and related roles). A separate non-person actor, the **queue display device**, is read-only and uses a rotatable token instead of a login.
- **Scale:** under 10 concurrent users, about 5,000 client records as the design limit.
- **Locale:** English UI, time zone `Asia/Manila`, Philippine mobile format `09XX-XXX-XXXX`.
- **Data sensitivity:** personal and legal-case information (RA 10173, Data Privacy Act). Security and privacy outrank every other quality attribute.

---

## 2. Tech stack

Use the **latest stable** version of each tool at scaffold time. Verify versions against official docs or the npm registry rather than relying on memory, then pin them in `package.json` and commit the lockfile.

| Layer | Choice | Notes |
|---|---|---|
| Framework | **Next.js (App Router) + TypeScript** | Server Components and Server Actions; one codebase for UI and backend |
| UI | **Tailwind CSS** (shadcn/ui optional) | Teal/blue Figma design; accessible tables, dialogs, forms |
| Hosting | **Vercel** | Preview deployment per PR; production on a custom domain |
| Database | **Supabase Postgres** | Migrations via Supabase CLI, kept in Git |
| Auth | **Supabase Auth + `@supabase/ssr`** | Secure cookie sessions; mandatory email-code step-up verification for all users (custom — not Supabase's native TOTP/MFA; see DEV-02) |
| Access control | **Row Level Security + `profiles.role`** | Default deny on every table |
| Data access | **`supabase-js` from server code only** | HTTPS API; service-role key in server env vars only |
| Validation | **Zod** | Shared schemas for forms and server checks |
| Testing | **Vitest, Playwright, pgTAP** (`supabase test db`) | Unit, end-to-end, and RLS tests |
| CI/CD | **GitHub Actions + Vercel** | Lint, type-check, tests, migration check |
| Backups | **Supabase backups + `supabase db dump` + `age`** | Encrypted local export for HLT |
| Package manager | **pnpm** | Do not mix in npm or yarn lockfiles |

**Next.js 16 note:** the `middleware.ts` file convention is deprecated and renamed to `proxy.ts` (exported function `proxy`, Node.js runtime). Use `proxy.ts`, never `middleware.ts`. The SARD v1.2 still says "middleware"; treat that as `proxy.ts` and flag it for the next SARD revision.

Do **not** introduce a different framework, ORM, auth library or hosting provider without explicit approval.

---

## 3. Setup and commands

> Fill in exact script names once the project is scaffolded. Keep this section accurate; update it in the same PR that changes any command.

```bash
pnpm install                 # install dependencies
cp .env.example .env.local   # then fill in DEV project values (never production)
supabase start               # local Supabase (Docker required)
supabase db reset            # apply migrations + fake-data seed locally
pnpm dev                     # run Next.js locally

pnpm lint                    # ESLint
pnpm typecheck               # next typegen && tsc --noEmit
pnpm test                    # Vitest unit tests
pnpm test:e2e                # Playwright end-to-end tests
supabase test db             # pgTAP RLS / permission tests (release-blocking)
```
`pnpm typecheck` runs `next typegen` first because Next.js generates
the `LayoutProps` / `PageProps` types into `.next`, which does not exist
on a fresh clone or in CI.

**Environments (interim):** Two environments only — local Supabase (`supabase start`, no cloud slot used) for development and testing, and one free-tier cloud project for production. No true cloud staging environment until HLT commits to a paid plan. Preview and dev work must still **never** point to production data. See DEV-01 in Section 15.

**Environment variables** (names only; never commit values):

```
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY      # server only, never exposed to the browser
ENFORCE_IP_ALLOWLIST           # default "false" (deferred feature flag)
CLINIC_ALLOWED_IPS             # comma-separated; used only when the flag is on
QUEUE_TOKEN_SECRET             # signs the rotatable queue-display token
```

**Dev on LAN:** to open `pnpm dev` from another device (e.g. `192.168.18.10`), list that host in `allowedDevOrigins` in `next.config.ts`, then restart the dev server. Dev only; never put real production hosts there.

Only variables prefixed `NEXT_PUBLIC_` may reach the browser. Everything else stays server-side.

---

## 4. Suggested project structure

```
/app
  /(auth)/login, /mfa, /pending   # public: login only, rate limited
                                  # /mfa: email-code step-up verification
                                  # (DEV-02), shown after password sign-in,
                                  # before full session access
                                  # /pending: signed-in but status != Active
                                  # (awaiting approval or disabled); no
                                  # client/case data reachable from here
  /(app)/dashboard
  /(app)/appointments
  /(app)/clients, /clients/[id]
  /(app)/attorneys
  /(app)/deadlines
  /(app)/settings                                 # Personal settings for Secretary/Staff; Admin redirects to /admin/settings
  /(app)/admin/users, /logs, /settings, /backup   # Admin only; /admin/settings also shows the shared personal controls
  /queue/display                 # token-gated, read-only
  /api/export/...                # route handlers: clients, attorneys, appointments, and activity logs .csv
/components                      # UI components
/lib
  /supabase                      # server + browser client factories
  /validation                    # Zod schemas (shared by forms and actions)
  /rules                         # business rules (deadline status, age, etc.)
  /auth                          # role checks, session helpers
/supabase
  /migrations                    # tables, RLS policies, triggers, views
  /tests                         # pgTAP RLS tests
  seed.sql                       # FAKE data only
/tests                           # Vitest + Playwright
/scripts                         # encrypted local backup export
proxy.ts                         # Next.js 16 request proxy (replaces middleware.ts): session check; step-up verification gate; optional IP allowlist check
next.config.ts                   # includes allowedDevOrigins for LAN dev access
```

---

## 5. Architecture rules (non-negotiable)

1. **Server-side data access only.** The browser never receives a privileged key. Reads and writes go through Server Components, Server Actions and route handlers.
2. **Authorization is enforced twice:** in server code (re-check the role in every Server Action) and by Postgres RLS. Never rely on hiding UI elements.
3. **RLS on every table, default deny.** Anonymous, `Pending` and `Disabled` users match no policy. Every new table ships with RLS enabled and a pgTAP test in the same migration PR.
4. **The service-role key** exists only in server environment variables, and is used only for admin operations (create user, approve, reset password, deactivate). It must never appear in client bundles, logs, the repo or screenshots.
5. **Passwords** are handled entirely by Supabase Auth. Never store, hash or log passwords in our code.
6. **Audit log is written by database triggers** so the UI cannot skip it. It is **append-only**: update and delete rights are revoked.
7. **Archive, never hard-delete.** Staff cannot delete. Only Admin can restore or purge. User accounts are deactivated, never deleted.
8. **Notes and replies retain immutable attribution** (author + creation timestamp); active users may edit or delete their own notes and replies, active Admins may edit or delete any note or reply, and top-level notes with replies cannot be deleted until their replies are removed.
9. **Migrations only.** Never change the schema by hand in the Supabase dashboard; every schema change is a migration committed to Git.

### Access model (Decision D-01, interim Option B)
The app is hosted in the cloud and reachable from the internet. Protection is login, mandatory step-up verification (DEV-02), RLS, rate limiting, lockout and alerts.
The **clinic-IP allowlist is deferred, not cancelled.** Build it behind `ENFORCE_IP_ALLOWLIST` (default off), with the `proxy.ts` check and a matching disabled Vercel firewall rule. Do not remove it and do not enable it without approval.

---

## 6. Roles and permissions

| Capability | Admin | Secretary | Staff |
|---|---|---|---|
| Log in/out, change own password, complete step-up verification | ✅ | ✅ | ✅ |
| Personal settings: change own name and profile picture | ✅ | ✅ | ✅ |
| View dashboard, appointments, clients, attorneys | ✅ | ✅ | ✅ |
| Add/edit clients and attorneys; change client status | ✅ | ✅ | ❌ |
| Add appointments | ❌ | ✅ | ❌ |
| Edit/cancel appointments | ✅ | ✅ | ❌ |
| Add tasks and deadlines | ✅ | ❌ | ❌ |
| Edit tasks and deadlines | ✅ | ✅ | ❌ |
| Submit an assigned task for Admin review | ❌ | ❌ | ✅ (own assigned task only) |
| Approve or return a submitted task; directly complete open work | ✅ | ❌ | ❌ |
| Archive and restore tasks | ✅ | ❌ | ❌ |
| Add notes; edit/delete own notes and replies (Admin: any; top-level notes only when no replies exist) | ✅ | ✅ | ✅ |
| Be assigned tasks and deadlines | ❌ | ✅ | ✅ |
| Export client info to text (always logged) | ✅ | ✅ | ✅ |
| Operate queue (check-in, call next, done) | ✅ | ✅ | ✅ |
| Archive and restore clients | ✅ | ❌ | ❌ |
| View/export Activity Logs; security alerts | ✅ | ❌ | ❌ |
| Manage users (create, approve, reset, deactivate, change role) | ✅ | ❌ | ❌ |
| System settings, backup status/restore, rotate queue token | ✅ | ❌ | ❌ |

The Secretary role and its permissions were approved October 29, 2026. Only Admin can assign or change a user's role. The SARD v1.2 addendum records this approved change to its original two-role assumption and FR-AUTH-02.

On November 12, 2026, the owner restricted creation by role: only Secretary may add appointments, and only Admin may add tasks. Admin and Secretary may still edit existing appointments and tasks under the prior workflow rules. Staff permissions are unchanged. This supersedes the shared creation permissions in the table above and earlier text below.

The owner subsequently restricted Staff record access on October 29, 2026. Staff can view shared clients, attorneys, appointments, and tasks, but cannot create or edit those records or change client or appointment status. Staff can submit only their own assigned open or returned tasks for Admin review. Admin and Secretary retain their existing daily record access; other Staff capabilities in this table are unchanged.

On November 3, 2026, the owner removed the Appointments page and the Dashboard appointment summary from the Staff interface. Staff requests to `/appointments` redirect to `/dashboard`; Admin and Secretary retain both views. This supersedes the Staff appointment-view entry above and in the SARD. Database read permissions are unchanged.

On November 3, 2026, the owner removed task completion from Secretary. Secretary can still create, edit, and assign tasks, including tasks assigned to Secretary, but cannot change task status. At that time, Admin could mark any open task done and Staff could mark only their own assigned open tasks done; the November 4 review workflow below supersedes direct Staff completion.

On November 4, 2026, the owner approved Admin review for Staff tasks. Staff may submit an assigned open or returned task, changing it to Awaiting approval. Admin verifies the document outside CareTracker and approves it as Done or returns it as Needs changes with a required comment. Staff can see feedback and resubmit. Submitted and returned tasks remain active deadlines until approved. Admin may directly complete open or returned tasks. Secretary still cannot change task status. Task details are locked during review, and review comments are retained in task history without copying them into Activity Logs. No case document uploads or email notifications are part of this workflow. This supersedes the earlier direct Staff completion wording.

On November 5, 2026, Staff resubmission of a returned task requires a comment describing the changes made. Admin sees the latest Staff explanation in Review task, and each explanation remains with its submission in Review history. First submissions still need no comment. Staff explanations remain private to Admin and the assigned Staff member and are excluded from Activity Logs.

On November 6, 2026, Admin direct completion of an open Staff-assigned task requires its first submission; Admin can still directly complete returned Staff work and open Secretary-assigned work. Admin can archive an unlocked task from Edit Task and restore it from the Admin-only archived tasks page. Archived tasks leave active task views and deadline counts while retaining status and review history. Restore requires an active client and assignee. Secretary and Staff cannot archive or restore tasks.

On November 6, 2026, the owner approved nine one-hour Manila appointment slots from 8:00 AM to 5:00 PM for Add and Edit Appointment. Each selected date allows one non-cancelled appointment per overlapping hour; cancellation frees the time. Existing off-slot appointments remain at their saved time until rescheduled. New and rescheduled bookings must use a listed slot, and overlapping bookings are blocked by the database. On November 25, 2026, past dates and passed Manila time slots were blocked in the appointment form and server action for new and rescheduled bookings (superseding the FR-APT-07 past-appointment confirmation warning); unchanged historical appointments may still have non-schedule fields updated.

On November 7, 2026, the owner approved archiving an attorney when no non-archived client remains linked. Archived clients retain their attorney link for history and do not block attorney archiving. Admin must restore the attorney before restoring one of those clients. Admin and Secretary may archive attorneys; only Admin may restore attorneys or clients. This supersedes the earlier rule that archived clients block attorney archiving.

On November 8, 2026, the owner approved restoring an archived client without first restoring its archived attorney. That restore clears the current attorney link and records the former link in read-only history; restoring the attorney later never relinks the client. An attorney still linked and available remains assigned on client restore. Admin and Secretary can edit an unassigned client without assigning an attorney, or use Edit Client to add a new attorney or select an available one. New clients still require an attorney. This supersedes the November 7 client-restore ordering rule.

On November 19, 2026, the owner approved editing and deleting client and attorney notes and replies. Active Admin, Secretary, and Staff users may edit or delete their own top-level notes and replies, and active Admins may edit or delete any note or reply. Top-level notes that have replies cannot be deleted until their replies are removed; deleting a reply-free top-level note removes any pin on that note. Author attribution and creation timestamps remain immutable, and note or reply edits and deletions write metadata-only Activity Log events. This supersedes the earlier insert-only note restriction.

On November 26, 2026, the owner added the Procedures / Requirements checklist on the Client Information page (`Battery of Exams`, `Marital History`, `Witnesses`, `Home Visit`, `Letter of Invitation`, and `Judicial Affidavit`). Admin and Secretary may enter manual `Date Created` values and toggle completion status (`Date Completed` is hidden until checked, auto-populated in `Asia/Manila` by the database when checked, and cleared when unchecked); Staff has read-only date/status access. All active users (Admin, Secretary, and Staff) may add, pin/unpin, and edit/delete their own procedure notes (Admin may edit/delete any procedure note).

**Defaults in effect (pending client confirmation):** all Staff can see all clients (Q-03). Accounts are admin-created only, with no open sign-up (Q-04). If a "Sign Up" button remains in the UI, it only creates a `Pending` account that RLS blocks from all data (relabel it "Request access").

---

## 7. Data model and business rules

**Entities:** `profiles` (role, status), `clients`, `respondents`, `attorneys`, `appointments`, `tasks`, `notes`, `client_procedures`, `client_procedure_notes`, `client_procedure_note_pins`, `activity_log`, `queue_entries`, `settings`, `backup_runs`.

Key relationships: a client has **one** respondent and **one** attorney; an attorney has **many** clients; a client has many appointments, tasks and notes. `profiles.id` equals the Supabase Auth user id.

The petitioner/client and respondent each have a separate `sex` value: Male, Female, Non-Binary, or Prefer not to Say. New records require both selections; pre-existing null values stay null until edited and do not block unrelated edits or restoration. The client detail page labels null as Not recorded. Only Admin and Secretary may edit these fields.

The petitioner/client and respondent also each have `birthplace` and `facebook_account` text fields (up to 200 characters). New records require `birthplace` for both people; pre-existing null values stay null (`Not recorded` on the client detail page) until edited, while recorded values cannot be cleared back to blank. `facebook_account` is optional free text (accepting a name, handle, or profile link), normalizes blank values to null, and displays `Not provided` when omitted. Only Admin and Secretary may edit these fields.

| ID | Rule |
|---|---|
| BR-01 | Deadline status is computed in a `deadline_status` view: **Overdue** if due date is before today and not done; **Due Soon** if due within N days (default 3, inclusive, configurable); otherwise **Upcoming**. |
| BR-02 | Marking a case Completed sets the client Inactive (after confirmation) and removes their open deadlines from the dashboard. |
| BR-03 | Priority clients and clients with overdue tasks appear first on the dashboard, highlighted in red. |
| BR-04 | Age is derived from birthdate; birthdates cannot be in the future. New petitioner and respondent records, and changed birthdates, must calculate to at least 1 year old in Asia/Manila. Existing under-one birthdates may remain unchanged during unrelated edits. |
| BR-05 | One attorney record is reused across clients; editing it updates every linked client. |
| BR-06 | Staff cannot hard-delete; archiving hides a record; Admin can restore or purge. |
| BR-07 | Every create, update, status change, archive, export and login event writes an activity-log row. Log rows are never modified. |
| BR-08 | Accounts are deactivated, not deleted, so history stays meaningful. |

Activity-log entries reference the record (`entity_type`, `entity_id`) and **never copy sensitive field values**.

---

## 8. Security rules for agents

- **Never** use, create, paste or commit real client data. Use fake data only in dev, tests, seeds, demos and screenshots.
- **Never** commit secrets, keys, `.env*` files (except `.env.example` with empty values), or backup files.
- **Never** log sensitive values (names, birthdates, addresses, contacts, notes) or passwords.
- Login errors are **generic** ("Invalid email or password") and never reveal whether an account exists.
- Passwords: Admin-issued temporary passwords are randomly generated 10-character passwords emailed directly to the user's registered email address on account creation or password reset (never shown to the Admin); users must replace them with a password of at least 10 characters after email-code verification. Lock out or back off after 5 failed attempts. Rate-limit login at Vercel and in Supabase.
- Verified sign-in access lasts **24 hours** from a successful email-code check or remembered-account sign-in, regardless of activity. There is no 10-minute idle timer. Supabase Auth must still have a valid session; sign-out clears the current step-up verification.
- **Step-up verification is mandatory for all users (Admin, Secretary, and Staff).** DEV-02: this is email-based, not TOTP — see Section 15. After password sign-in, a 6-digit code is emailed to the user's address on file; the session is not elevated to full access until the code is verified. Codes expire after a short window (target: 10 minutes) and are single-use. Rate-limit verify attempts the same way login attempts are rate-limited (lockout rule, above) to prevent brute-forcing a 6-digit code.
- If a user selects **Remember this workstation for 1 day** and successfully verifies the email code, a separate signed, HttpOnly cookie may skip the email-code step after a later successful password or Google sign-in for up to 24 hours. Each remembered account on the browser retains its own original expiry, including across account switches and sign-out. It does not grant a session or extend the separate 24-hour step-up cookie. A later successful sign-in for a remembered account issues a fresh step-up cookie.
- Approved Google sign-in automatically remembers that account on the browser for 24 hours after a successful email-code check, even if the checkbox is unchecked. Password sign-in requires the checkbox to create a new remembered entry. The Google callback marks this intent with a short-lived, signed, user-bound cookie; a valid email code is still required before the remembered entry is issued.
- Security headers: CSP, HSTS, `noindex`; secure, HttpOnly, SameSite cookies; CSRF-safe Server Actions.
- Queue display shows **queue numbers or initials only**, via a signed, rotatable, read-only token that cannot be used to log in.
- Parameterized queries only (through the Supabase client). Encode all output.
- No real client data in any environment until the Phase 5 security checklist and the allowlist re-evaluation are signed off (NFR-SEC-08).

---

## 9. Coding conventions

- **TypeScript strict mode.** No `any` without a justifying comment. Prefer Zod-inferred types.
- **Validation:** one Zod schema per form/action, shared between client form and server check. Rules: required fields, PH mobile format `09XX-XXX-XXXX`, email format, no future birthdates, age calculated from birthdate.
- **Dates and times:** store UTC (`timestamptz`), display in `Asia/Manila`. Activity-log time has millisecond precision.
- **Server Components by default;** add `"use client"` only where interactivity requires it.
- **Mutations** go through Server Actions or route handlers that: (1) verify the session, (2) re-check the role, (3) validate input with Zod, (4) perform the change, (5) rely on triggers for audit logging.
- **Business rules** live in `/lib/rules` (and SQL views/functions where they must be authoritative), with unit tests. Do not scatter them across components.
- **Accessibility:** status badges always have a **text label** (never color alone: Overdue = red, Due Soon = yellow, Upcoming = green); keyboard-friendly forms; readable contrast; works at 1366×768 minimum on desktop and tablet.
- **UI states:** every screen needs empty, loading, error, validation and confirmation states (for example "Mark Completed?").
- Use the real person's name in the greeting ("Good Day, [name]!") and real counts in pagination.
- Keep PRs small and focused; commit messages in imperative mood.

---

## 10. Testing and Definition of Done

**Testing layers:** Vitest for unit tests (deadline status, validation, rules), pgTAP for RLS and permission tests, Playwright for core end-to-end flows (add client, book appointment, check deadlines, export), plus the security checklist and a quarterly restore drill.

**RLS and permission tests are release-blocking in CI.** They must prove that anonymous and pending users read nothing, that Staff cannot reach Admin-only data, and that the service-role key never appears in browser bundles.

A task is **done** only when:
- [ ] It meets its acceptance criteria and requirement ID(s).
- [ ] It has been reviewed (at least one other member; CI green before merge).
- [ ] Tests are written for rules and permissions.
- [ ] An audit-log entry exists wherever required.
- [ ] No sensitive data appears in logs, fixtures or screenshots.
- [ ] Setup or doc changes are documented (README, this file).

---

## 11. Build order (reference)

| Sprint | Weeks | Scope (requirement IDs) |
|---|---|---|
| Foundation (P2) | W3-4 | Supabase/Vercel projects, scaffold, CI, first migrations + RLS baseline, login-to-DB walking skeleton, allowlist flag (off) |
| Sprint 1 | W5-6 | FR-AUTH-01 to 08, 10, 11; FR-LOG-01/02; FR-SET-01; app shell |
| Sprint 2 | W7-8 | FR-CLI-01 to 07, 10; FR-ATY-01 to 03 |
| Sprint 3 | W9-10 | FR-APT-01 to 07; FR-TSK-01 to 05 |
| Sprint 4 | W11-12 | FR-DASH-01 to 07; FR-CLI-08/09/11/12; FR-EXP-01 to 04; FR-QUE-01 to 04; FR-SET-02/03; FR-LOG-03 |
| Hardening (P5) | W12-13 | FR-BKP-01 to 07; security checklist; load test; runbook |

**MVP cut line (cut in this order if time runs short):** queue display, calendar view, offsite backup copy, duplicate/conflict warnings, configurable settings, log CSV export.
**Never cut:** login and roles, step-up verification and lockout, client/attorney records with search, appointments, deadlines, dashboard, export to text, activity log, encrypted backup and restore drill.

---

## 12. Out of scope for v1

Do not build these, even if they seem helpful:
- Digital document or case-file scanning/storage. Small personal profile pictures are the sole approved Supabase Storage exception; they use a private bucket and are unrelated to case files.
- Clinical content: test results, session notes, diagnoses (the Add Note dialog must warn users not to type clinical details)
- Billing, payments, payroll, inventory
- Patient portal, SMS/email notifications, native mobile apps, court-system integration
- Officially supported remote-access features

---

## 13. Backup and recovery (for scripts in `/scripts`)

- Production is currently on a **free** Supabase plan pending HLT commitment (see DEV-01 in Section 15). Target: upgrade to a paid plan before go-live (M7) to enable automated daily backups and PITR.
- Local export: `supabase db dump`, encrypted with `age` (or GPG, AES-256), written to the clinic's external drive, at least weekly (target nightly).
- Retention: 7 daily, 4 weekly, 12 monthly. Record a checksum and verify integrity after every run. Write the last-success time to `backup_runs`.
- The encryption key is **never** stored on the backup drive.
- Restore drill: restore into a fresh staging Supabase project, sign in, spot-check records. Run before go-live and quarterly.

---

## 14. Working agreement for the AI agent

1. **Read before writing.** Check the relevant SARD requirement ID and this file before starting a task.
2. **Confirm before building.** For anything beyond a small, clearly scoped change (new tables, schema or RLS changes, new dependencies, new routes, deviations from this file), summarize your plan and wait for approval.
3. **Don't invent requirements.** If something is unspecified (for example, open questions Q-03, Q-04, Q-13 to Q-15), use the documented default, say so, and flag it.
4. **Flag conflicts.** If code, the SARD and this file disagree, stop and ask.
5. **Security first.** When in doubt between convenience and security, choose security, and mention the trade-off.
6. **Keep changes minimal and reversible.** Prefer small PRs with tests; never rewrite unrelated code.
7. **Never touch production** data, projects or keys. All work targets development or staging with fake data.
8. **Update docs.** If you change setup, commands, schema or conventions, update README and this file in the same PR.

---

## 15. Deviations and assumptions

These are known, documented departures from the SARD. Each must be re-evaluated at the trigger noted.

| ID | Deviation | Reason | Impact | Upgrade trigger |
|---|---|---|---|---|
| DEV-01 | Two Supabase environments instead of three (local + one free-tier cloud project) | Free tier limit; HLT not yet committed to production | No true cloud staging; manual backups only; project may pause after ~1 week of inactivity; no PITR | HLT commits to production use — raise at M5 and M7 |
| DEV-02 | Email-code step-up verification instead of TOTP-based MFA, for all users instead of Admin-only | Team/client preference for inbox-based verification over an authenticator app | Weaker than TOTP if the user's email account is itself compromised (both factors can fall together); not Supabase's native MFA/AAL system, so it's custom-built (token generation, email delivery, verify endpoint, session step-up flag) rather than `supabase.auth.mfa.*` | Re-evaluate if an incident or audit flags email-based 2FA as insufficient for RA 10173 compliance |

**DEV-01 detail — Two Supabase projects (free tier interim)**

- **Development and testing:** local Supabase via `supabase start` (Docker). No cloud project slot used. Run all migrations and seeds here first.
- **Production:** one free-tier Supabase cloud project. Fake data only until NFR-SEC-08 and the go-live gate (M7) are signed off.
- **Backups on free tier:** no automated downloadable backups. Use manual CLI dumps instead:
  ```bash
  supabase db dump --db-url "postgresql://postgres:[password]@db.[project-ref].supabase.co:5432/postgres" -f backup.sql
  ```
  Encrypt with `age`, store on external drive, record checksum. Run before every significant migration or change at minimum.
- **Free tier risks to monitor:** project pauses after ~1 week of inactivity; no PITR; no vendor-side downloadable backup copies.
- **No real client data** in any environment until the paid plan is in place and the Phase 5 security checklist (NFR-SEC-08) is signed off.

**DEV-02 detail — Email-code step-up verification**

- Replaces Supabase's built-in TOTP/MFA (which the SARD and the original AGENTS.md draft specified) with a custom second factor: after password sign-in, a 6-digit code is generated server-side and emailed to the user's registered address.
- Applies to **every** user, not Admin-only — the SARD's "mandatory for Admin, recommended for Staff" is overridden by this deviation per team instruction (Oct 11, 2026).
- The session is held at an unverified state (a custom flag, not Supabase's AAL/MFA state) until the code is confirmed; `proxy.ts` and `requireActiveUser()` (or an equivalent helper) must check this flag in addition to `profiles.status`.
- Local dev: codes are sent through Supabase's local SMTP testing inbox (`supabase/config.toml` `[local_smtp]`, already enabled, port 54324) — no real email sending needed in dev.
- Production: requires a real SMTP/email provider configured in `[auth.email.smtp]` of the cloud project (currently unset) — flagged as a setup dependency for the PR that implements this.
- `supabase/config.toml`'s `[auth.mfa.totp]` block stays disabled (`enroll_enabled = false`, `verify_enabled = false`); it is not used by this flow.

# Issue in SMTP Cloud in Brevo (October 22, 2026)
It does not send the mail in designated mail, I think there is a problem in domain part

# Vercel Problem after Sign In in Google (October 22, 2026)
It goes to Vercel Page after Google Sign In

---

*Last aligned with SARD v1.2 (Draft), Oct 2, 2026. Updated Oct 7, 2026 (DEV-01: two-project setup, free tier interim). Updated Oct 11, 2026 (DEV-02: email-code step-up verification replaces TOTP MFA, applies to all users). Re-check vendor limits (Vercel, Supabase plans, Network Restrictions, backup retention) at setup time; they change.*

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
