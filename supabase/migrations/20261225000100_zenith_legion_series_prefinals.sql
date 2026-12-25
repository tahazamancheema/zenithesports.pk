-- ════════════════════════════════════════════════════════════════════════════
-- Zenith Legion Series — new roadmap (25 Dec 2026):
--   Qualifiers → Quarterfinals → Semi-Finals → Pre-Finals → Grand Finals.
--
-- Qualifiers and Quarterfinals are finished and have no page any more. Group
-- selection runs only for:
--   sf  Semi-Finals   /zenithlegionseries/semifinals   4 groups × 9, slots from 5
--   pf  Pre-Finals    /zenithlegionseries/prefinals    2 groups × 10, slots from 5
-- Grand Finals slots are handed out by the organisers directly (no page).
--
-- Same rules and tables as the knockout stages (zls_stages, zls_stage_groups,
-- zls_stage_teams); this only adds the Pre-Finals stage. Group data and
-- WhatsApp links are loaded in the SQL editor or the admin Schedule tab.
-- ════════════════════════════════════════════════════════════════════════════

alter table zenith.zls_stages drop constraint if exists zls_stages_code_check;
alter table zenith.zls_stages add constraint zls_stages_code_check check (code in ('qf', 'sf', 'pf', 'gf'));

insert into zenith.zls_stages (code, name, sort) values ('pf', 'Pre-Finals', 3)
on conflict (code) do nothing;

update zenith.zls_stages set name = 'Semi-Finals', sort = 2 where code = 'sf';
update zenith.zls_stages set name = 'Pre-Finals', sort = 3 where code = 'pf';
update zenith.zls_stages set sort = 4 where code = 'gf';

select zenith.apply_app_role_grants();
