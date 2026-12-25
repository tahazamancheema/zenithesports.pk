-- Zenith Legion Series: where each team came from, for the admin's all-teams list.
-- 'registration' = imported from the registration form (the 7-8 Dec imports);
-- 'admin'        = created later by staff on the admin page (bought slots, replacements).
alter table zenith.zls_teams add column if not exists source text not null default 'admin';
alter table zenith.zls_teams drop constraint if exists zls_teams_source_check;
alter table zenith.zls_teams add constraint zls_teams_source_check check (source in ('registration', 'admin'));
update zenith.zls_teams set source = 'registration' where created_at < timestamptz '2026-12-10 00:00+05';
