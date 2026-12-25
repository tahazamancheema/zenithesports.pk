# Zenith ecosystem — operations runbook

Audience: Zenith administrators and whoever is on call for the website.

## Admin panel and roles

All staff work in one admin panel at `www.zenithesports.pk/admin` (old console addresses redirect
there). The sidebar shows only the sections a person's roles allow, and every page and action
checks the same permissions on the server.

| Role | Can do |
|---|---|
| Owner | Everything, including staff and roles |
| Administrator | Everything except staff and roles, and deleting evidence |
| Tournament manager | Tournaments, forms, games, registrations and Looking for Team, every game |
| Game manager | Tournaments, forms and registrations for their assigned games only |
| Registration reviewer | Approves, rejects and waitlists entries; moderates Looking for Team (optionally limited to games) |
| AntiCheat reviewer | Reports, alerts, flags, manual entries and scans |
| Inbox manager | Contact messages, production bookings and inquiries, the Points waitlist |
| Production manager | ZenithProduction bookings, inquiries and its page settings |
| Website developer | Site settings, announcement bar, media and team pages |
| App manager | ZenithPoints waitlist and its page settings |

Sessions last 12 hours, or 1 hour idle. Ten failed attempts per account (or twenty per network) in
15 minutes pause sign-in; eight consecutive failures lock the account for 15 minutes.

**Staff accounts** — Admin panel → Staff & roles (Owners only). In production staff sign in with
Google or email through Supabase Auth using the address on their staff record (the record links
itself on first sign-in); "Sign out everywhere" ends their admin sessions. Locally, new accounts
and password resets produce a one-time password shown once; share it privately. Changing roles or
disabling an account signs that person out everywhere. The last active Owner cannot be removed.
If every Owner is locked out, run `npm run admin:bootstrap` only after removing the
locked accounts' `super_admin` (Owner) role directly in the database, and record why.

## Running a tournament

1. Registrations → Form builder: create or copy a template, add only the questions this event
   needs (team, roster, IDs and contact are always collected), preview, **Save & publish**.
2. Admin panel → Tournaments → New: game & format, schedule (in the tournament's timezone),
   capacity, roster limits, approval/waitlist/phone rules, the published form, rules, prizes, links.
3. Publish. The public page and registration open at the configured time.
4. Review in Admin panel → Registrations (live). Rejections and disqualifications require a reason,
   which the team sees. Bulk actions apply to up to 100 entries and skip illegal transitions.
5. Entries with AntiCheat alerts are marked; they are never auto-approved. AntiCheat reviewers decide
   in the admin panel under AntiCheat.
6. Export CSV for brackets or check-in. Cells are escaped against spreadsheet formula injection, and
   every export is logged.
7. Cancelling a tournament requires a public reason and cancels all active entries.

## Zenith Legion Series group portal

`www.zenithesports.pk/zenithlegionseries`: each team enters its one-time key (`ZLS-XXXX-XXXX`) and picks one
group. The database enforces that a choice is final and that no group exceeds its capacity. Teams, groups and
WhatsApp links are loaded in the Supabase SQL editor, never committed. Open or close selection with
`update zenith.zls_settings set is_open = true|false`. See who is where: `select * from zenith.zls_roster`.
Moving a team needs the staff override described at the top of the migration
`20261207000100_zenith_legend_series_groups.sql`.

## AntiCheat

- **Reports**: verify the typed UID appears in the evidence. Approval is impossible without ticking
  the UID-match confirmation (enforced by the database too). Unclear evidence → *Ask for
  clarification* or *Reject*.
- **Approving** creates a verified flag and immediately scans all current and historical records.
- **Flags** can also be recorded directly for disciplinary decisions. Phone numbers and shared IDs
  are indicators for review — choose the confidence honestly.
- **Alerts** must be dismissed or resolved with a note. Rescans never duplicate alerts and never
  reopen ones a reviewer closed.
- **Scans & retention**: run a full scan after imports or rule changes; resume failed runs; purge
  expired evidence (unapproved reports keep evidence 180 days).

## Production bookings and inquiries

A booking request is not a booking. Move it through *under review* / *needs info* to *confirmed*
or *declined*; customers are emailed on those changes when email delivery is configured.

## Notifications

Email (Resend) and Discord are optional. Unconfigured providers are shown on the HQ overview and
their notifications are recorded as `skipped`. Discord receives summaries only — never personal data.

## Incidents

| Symptom | Check |
|---|---|
| Pages show "Signal interrupted" | Vercel function logs for the digest shown on the page; database reachability (`DATABASE_URL`). |
| Console "Offline" indicator | `DATABASE_LISTEN_URL` must be a session-mode (5432) connection; updates still arrive via the event cursor within seconds. |
| "Too many submissions" for real users behind one network | Limits are per hashed IP in `zenith.rate_limits`; delete the specific key if needed. |
| Hisaab broken | It is static and independent; check `/hisaab/admin` headers (see DEPLOYMENT §6) and its own Supabase login. Never "fix" it from this repository. |
| Suspected data issue | Audit log (HQ → Audit log) records every privileged and public action; it is append-only. |

## Backups

Supabase daily backups/PITR plus a manual `pg_dump` before any schema change (DEPLOYMENT §1).
Migrations are additive and checksummed; add new files rather than editing applied ones.

### Legion Series — Qualifiers Round (`/zenithlegionseries/qualifiersround`)

- Qualified teams keep their first-round key. Only teams listed in `zenith.zls_qr_teams` can pick a group; any other key gets "not on the qualified list".
- Add each day's qualified teams (as `zenith_app`): `insert into zenith.zls_qr_teams (team_id) values (…) on conflict do nothing;`
- 7 groups (`zenith.zls_qr_groups`), 14 teams each, slots numbered from 5 (`first_slot`). Open/close with `zls_settings.qr_is_open` / `qr_closes_at`.
- Admin: `/admin?round=qr` lists qualified teams with WhatsApp buttons and slot lists (names only, no numbers).
- Admins can manage the qualified list themselves on `/admin?round=qr`: mark first-round teams as qualified, create a new team (random key generated and encrypted server-side), or remove a team that has not chosen a group yet.
- Admins can change a team's group (or take it out of its group) from the Group column on `/admin`, in either round. Capacity is still enforced; in the Qualifiers Round the team gets the lowest free slot.

### Legion Series — knockout stages (Quarter Finals, Semi Finals, Grand Finals)

- Pages: `/zenithlegionseries/quarterfinals`, `/zenithlegionseries/semifinals`, `/zenithlegionseries/grandfinals`. Stage codes `qf`, `sf`, `gf`.
- Same rules as the Qualifiers Round: teams keep the key they already have; only teams on a stage's list (`zenith.zls_stage_teams`) can pick a group there; the choice is final; slots start at the group's `first_slot` (5).
- Groups live in `zenith.zls_stage_groups` (stage, id, name, schedule_label, starts_at, whatsapp_url, capacity). Load them in the Supabase SQL editor (WhatsApp links are never committed; this repository is public).
- Open/close a stage with `zenith.zls_stages.is_open` / `closes_at`.
- Grand Finals has one group, so a team on the Grand Finals list is placed straight away when it enters its key.
- Admin: `/admin?round=qf|sf|gf` — add teams from the previous round (or any team that has a key), create a brand-new team with a new key, remove a team that has not chosen yet, WhatsApp buttons and slot lists, group moves.

### Legion Series — new roadmap (from 25 Dec 2026)

- Roadmap: Qualifiers → Quarterfinals → Semi-Finals → Pre-Finals → Grand Finals. Only Semi-Finals (`/zenithlegionseries/semifinals`, 4 groups × 9) and Pre-Finals (`/zenithlegionseries/prefinals`, 2 groups × 10) have group selection; slots start at 5. Grand Finals is handled by the organisers (no page).
- `/zenithlegionseries` is the tournament page (roadmap, live round, how it works). The old Qualifiers Round, Quarter Finals and Grand Finals pages were removed.
- Old group records (first round, Qualifiers Round, earlier knockout stages) were cleared on 25 Dec; copies are in `zenith.zls_archive_20261225_*`. Teams and keys were kept.
- Admin `/zenithlegionseries/admin` (ZenithHisaab password; `/admin` is the staff console, `/admin/zls-links` is gone):
  - Semi-Finals and Pre-Finals tabs: the list of qualified teams with WhatsApp buttons (invite = key, link, schedule, steps, 24-hour deadline counted from the click, first come first serve), add teams, create a team that bought a slot (new key), remove, move groups.
  - All teams: every team with a key, registered (`zls_teams.source = 'registration'`) or added by admins (`'admin'`), with number, key, the rounds it is on; add or fix a WhatsApp number; add a team to a round.
  - Schedule & settings: open/close a round, edit groups and WhatsApp links.
