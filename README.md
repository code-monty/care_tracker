# CareTracker

Client and attorney monitoring system for **HLT Psychological Services**

Full context, architecture rules and conventions live in [`AGENTS.md`](./AGENTS.md). Read it before making changes — this README only covers day-to-day setup and commands.

## Prerequisites

- **Node.js** 22.x
- **pnpm** (version pinned via `packageManager` in `package.json`; `pnpm/action-setup` handles this in CI)
- **Docker Desktop** (or Docker Engine) — required for local Supabase
- **Supabase CLI** (installed automatically via `pnpm install` as a dev dependency)

## First-time setup

```bash
pnpm install                 # install dependencies
cp .env.example .env.local   # fill in LOCAL Supabase values (never production)
supabase start                # start local Supabase (Docker required)
supabase db reset             # apply migrations + fake-data seed locally
pnpm dev                      # run Next.js locally at http://localhost:3000
```

`supabase start` prints a local `API URL`, `anon key`, and `service_role key` the first time it runs. Copy those into `.env.local` — do **not** use the cloud project's keys for local development.

## Environments (interim — SARD v1.3, DEV-01)

This project currently runs **two** Supabase environments, not three, while HLT has not yet committed to a paid plan:

| Environment | Where | Purpose |
|---|---|---|
| Local | `supabase start` (Docker) | All development and testing |
| Cloud (free tier) | One Supabase project (`caretracker-dev`) | Interim production stand-in — **fake data only** |

No real client data goes into either environment until the Phase 5 security checklist (NFR-SEC-08) and the go-live gate (Milestone M7) are signed off. This is re-confirmed at Milestones M5 and M7 — see `AGENTS.md` Section 15 (DEV-01) for details.

## Environment variables

Copy `.env.example` to `.env.local` and fill in values for your **local** Supabase instance (from `supabase start` output):

```
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY      # server only — never exposed to the browser, never committed
ENFORCE_IP_ALLOWLIST           # default "false" (deferred feature flag, see D-01)
CLINIC_ALLOWED_IPS             # comma-separated; used only when the flag above is "true"
QUEUE_TOKEN_SECRET             # signs the rotatable queue-display token
STEP_UP_SECRET                 # signs the step-up-verified session cookie (DEV-02 email-code verification — see AGENTS.md Section 15)
```

Never commit `.env.local` or any file containing real keys. Only `NEXT_PUBLIC_`-prefixed variables may reach the browser.

## Google sign-in setup

Google sign-in is available only for existing, active Admin-created users. In the Supabase Dashboard, disable **Allow new users to sign up** for the cloud project, then enable the Google provider. Create a Google OAuth web client in Google Cloud and enter its client ID and secret into the Supabase Google provider settings. Add the Supabase Auth callback URL shown there to Google's authorized redirect URIs. Add `https://<your-app-host>/auth/callback` (and `http://localhost:3000/auth/callback` for local testing) to Supabase Auth redirect URLs; set the site URL to the matching app origin. Keep the Google secret only in Supabase settings.

For local Supabase, set `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` and `SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET` outside source control, set `[auth.external.google].enabled = true` in `supabase/config.toml`, and restart the local stack. The local project's `auth.enable_signup = false` prevents new OAuth identities; the callback also verifies the existing profile's ID, email, and active status before starting email-code verification. If Google returns an error, the login page displays a generic message. SMTP must be configured for the subsequent email-code step-up.

Google sign-in requires a real Google OAuth application and provider configuration; automated local checks cannot complete Google's hosted consent flow without those credentials.

## Remember this workstation

On either sign-in method, selecting **Remember this workstation for 1 day** and then successfully entering the email code stores a signed, HttpOnly cookie in that browser. Each remembered account has its own 24-hour expiry, so switching between accounts remembered on the same browser does not replace the earlier account's status. A successful password or Google sign-in for a remembered active user can skip the email code. Sign-out ends the current session but keeps the workstation remembered until its original expiry. An account that has not been remembered, or one with an invalid or expired entry, must verify by email. The remembered cookie does not itself sign anyone in. A verified sign-in uses a separate step-up cookie valid for 24 hours from email-code verification or a remembered-account sign-in, regardless of activity; Supabase Auth must also remain signed in. Activity does not restart the 24-hour window. The email code itself still expires after 10 minutes.

Google sign-in automatically remembers that approved account for 24 hours after its first successful email-code verification, even if the checkbox was not selected. Password sign-in still requires the checkbox to issue a new remembered entry. A remembered account continues to require its normal password or Google sign-in before access.

## Personal settings

Active Admin, Secretary, and Staff accounts can change their own name and password or upload a profile picture in Settings. Admins use `/admin/settings`; Secretary and Staff use `/settings`. Admins visiting `/settings` are redirected to their Settings page, which also remains the place for future Admin-only system controls. Password changes require the current password and a new password of at least 10 characters. JPEG, PNG, and WebP source pictures may be up to 2 MB; the browser resizes and compresses them to WebP before storing them in a private, per-user Supabase Storage bucket. The authenticated header shows the saved picture or its default avatar. Profile pictures are the only approved Storage upload; case documents are out of scope.

## Staff record access

Only Secretary books appointments; Admin and Secretary can reschedule them using nine one-hour Asia/Manila slots from 8:00 AM to 5:00 PM. Each date allows one active appointment per overlapping slot; cancelled appointments free their time. Existing appointments with other start times remain at their saved time until rescheduled. Past dates and passed Manila time slots cannot be selected for new or rescheduled appointments; existing historical appointments can still have non-schedule fields updated without rescheduling.

Staff can view shared clients, attorneys, appointments, and tasks. Admin and Secretary can add or edit clients and attorneys, edit existing appointments and tasks, and change client and appointment status. Only Secretary can add appointments; only Admin can add tasks. Staff can submit only their own assigned open or returned tasks for Admin approval. Other Staff access, including client information export and queue operations, is unchanged. (Note: Tasks and Deadlines UI and routes are currently hidden behind `TASKS_AND_DEADLINES_ENABLED = false` in `lib/config/features.ts`.)

Add Client records separate Sex values for the petitioner and respondent. Both require Male, Female, Non-Binary, or Prefer not to Say. Existing records with no value show Not recorded and remain editable; Admin and Secretary can fill these values later in Edit Client.

Add Client also requires Birthplace for both the petitioner and respondent, while Facebook account is an optional free-text field (name, username, or profile link) for each person. Pre-existing records without a recorded birthplace display `Not recorded` and remain editable without filling it; once recorded, birthplace cannot be cleared. Blank Facebook account values display `Not provided`. Only Admin and Secretary can edit these fields.

Add Client requires petitioner and respondent birthdates that calculate to at least 1 year old in Asia/Manila. Edit Client applies the same rule when either birthdate changes; an existing under-one birthdate may remain unchanged while other details are edited.

Admin and Secretary can archive an attorney after all non-archived linked clients have been reassigned or archived. Archived clients keep their attorney link until restored. When Admin restores a client whose attorney is archived, the client becomes temporarily unassigned and the former link appears in read-only attorney history. Restoring the attorney later does not relink the client. Admin and Secretary can save other client edits while unassigned, then use Edit Client to add a new attorney or select an available one. New clients still require an attorney. Only Admin can restore attorneys or clients.

The Staff interface does not show the Appointments page or Dashboard appointment summary. Direct Staff visits to `/appointments` redirect to `/dashboard`. Admin and Secretary retain both views; database read permissions are unchanged.

Secretary can edit and assign existing tasks but cannot create, submit, review, or complete them. Staff submit their own assigned tasks from Deadlines. Admin checks the document outside CareTracker, then uses **Awaiting Approval** to approve and mark a task Done, or return it with a required comment. Returned tasks show **Needs changes** and can be resubmitted. Submissions remain in open deadline counts and overdue tracking until approval. Admin may mark an open or returned task Done directly. Task details are locked while awaiting review; review history is visible to Admin and the assigned Staff member. Approval comments stay in CareTracker, without email or case-document uploads.

When resubmitting a returned task, Staff must describe the changes made. Admin sees the latest explanation in the Review task dialog, and each explanation remains in Review history. The first submission does not require a comment. Staff explanations are visible only to Admin and the assigned Staff member and do not appear in Activity Logs.

In Review task, an empty return comment highlights and focuses the comment field. Admin's **Mark Done** action is available for open Secretary-assigned work and returned Staff work; open Staff work must first be submitted. Admin can select **Delete task** in Edit Task to archive an unlocked task, then use **View archived tasks** on Deadlines to restore it. Archived tasks are hidden from task views and deadline counts, but their status and review history remain. Restore requires an active client and assignee. Secretary and Staff cannot archive or restore tasks.

Active Admin, Secretary, and Staff accounts can add, pin, and reply to client and attorney notes, and can edit or delete their own notes and replies; active Admins can also edit or delete any user's note or reply. A top-level note that has replies cannot be deleted until its replies are removed, while deleting a reply-free note automatically removes its pin. Note and reply edits and deletions are recorded in Activity Logs without copying note text.

Client Information pages also include a six-item **Procedures / Requirements** checklist (`Battery of Exams`, `Marital History`, `Witnesses`, `Home Visit`, `Letter of Invitation`, and `Judicial Affidavit`). Admin and Secretary can set manual `Date Created` values and check/uncheck completion status (which automatically sets or clears `Date Completed` in `Asia/Manila` time), while Staff have read-only access to dates and status. All active users can add, pin/unpin, and edit/delete their own procedure notes (Admin can edit/delete any note).

## Admin user management

Active Admins manage other accounts at `/admin/users`. They can create and assign Admin, Secretary, or Staff roles. Secretary can use daily records, appointments, and tasks and can receive task assignments; Secretary cannot access user management, activity logs, backups, Settings, or client archive/restore. New accounts become active immediately. Creation and password reset generate a random 10-character temporary password and email it directly to the user's registered email address without showing it to the Admin. Existing passwords cannot be retrieved. After sign-in and email-code verification, the user must set a new password of at least 10 characters before accessing app records. A reset invalidates earlier step-up verification for that account. Admins can also approve pending accounts, edit names and email addresses, change roles, and deactivate or reactivate users. Accounts are never deleted from this page, and the last active Admin is protected. Changing an email stops Google sign-in with the old Google address; password sign-in uses the new email.

## Common commands

```bash
pnpm dev          # run Next.js locally
pnpm lint         # ESLint
pnpm typecheck    # next typegen && tsc --noEmit
pnpm test         # Vitest unit tests
pnpm test:e2e     # Playwright end-to-end tests
supabase test db  # pgTAP RLS / permission tests (release-blocking in CI)
```

## Dev on LAN (optional)

To open `pnpm dev` from another device on the same network, add that device's host/IP to `allowedDevOrigins` in `next.config.ts`, then restart the dev server. Dev only — never add a production host there.

## Database changes

All schema changes go through Supabase migrations, committed to Git — never hand-edited in the Supabase dashboard.

```bash
supabase migration new <description>   # create a new migration file
supabase db reset                       # re-apply all migrations + seed, locally
supabase test db                        # run pgTAP tests against the reset database
```

Every new table must ship with Row Level Security enabled (default deny) and a corresponding pgTAP test in the same migration PR.

## Admin CSV backups (`/admin/backup`)

Active Admins can open `/admin/backup` to download UTF-8 CSV backups of **Clients** (with respondent and assigned attorney details), **Attorneys** (with linked-client counts), and **Appointments** (with `Asia/Manila` dates and times). Each export includes both active and archived records (marked with an `Archived` column) and writes a metadata-only `export` event to Activity Logs (`activity_log`).

The page tracks the latest CSV export timestamps and warns with `No export in 1 week` (`OVERDUE (>1 WEEK)`) whenever none of the three datasets has been exported in the last 7 days; exporting any dataset updates the status to `Exported within 1 week` (`UP TO DATE`). These CSV exports complement—and do not replace—the encrypted full-database backup procedure below.

## Manual backups (interim — SARD v1.3)

The cloud project is on Supabase's **free tier**, which has no automated downloadable backups or point-in-time recovery. Until HLT upgrades to a paid plan, backups are manual:

```bash
supabase db dump \
  --db-url "postgresql://postgres:[password]@db.[project-ref].supabase.co:5432/postgres" \
  -f backup-$(date +%Y%m%d).sql
```

Then encrypt the dump before it leaves your machine:

```bash
age -p -o backup-$(date +%Y%m%d).sql.age backup-$(date +%Y%m%d).sql
rm backup-$(date +%Y%m%d).sql   # never keep the unencrypted copy around
```

- Store the encrypted `.age` file on the clinic's external drive — never in this repo (see `.gitignore`).
- Target nightly, minimum weekly. Retention: 7 daily, 4 weekly, 12 monthly.
- Record a checksum (e.g. `shasum -a 256 backup-$(date +%Y%m%d).sql.age`) after every run and verify integrity.
- The `age` encryption key is **never** stored on the backup drive itself.
- This manual process is interim only. It is upgraded to vendor-backups + manual dual-layer once Supabase Pro is active (target: before Milestone M7 go-live). See `AGENTS.md` Section 13.

## Deployment

Hosted on **Vercel**, one production deployment per the `main` branch, preview deployments per pull request. Preview and local environments must never point at the cloud project if/when it is holding real data — see the environments table above.

## Contributing

- Keep PRs small and focused; commit messages in imperative mood.
- Before starting any task beyond a small, clearly scoped change, read `AGENTS.md` Section 14 (working agreement) — schema changes, new dependencies, new routes and deviations from that file require explicit approval first.
- CI (`.github/workflows/ci.yml`) runs lint, typecheck and Vitest on every PR. `supabase test db` (pgTAP) is release-blocking and should be run locally before pushing schema changes.
