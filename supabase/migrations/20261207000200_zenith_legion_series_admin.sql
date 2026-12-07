-- ════════════════════════════════════════════════════════════════════════════
-- Zenith Legion Series — admin send page (/admin/zls-links) and group alerts.
--
-- key_enc     the team key, AES-256-GCM encrypted with ZLS_KEY_SECRET (a Vercel
--             environment variable, never stored in the database), so admins can
--             send it on WhatsApp. A database leak alone does not reveal keys.
-- wa_sent_*   who opened the WhatsApp message for a team, and when.
-- email_sent_at  when the key email went out.
-- full_notified_at  set once when a group fills, so the slot list is emailed once.
-- ════════════════════════════════════════════════════════════════════════════

alter table zenith.zls_teams add column if not exists key_enc text;
alter table zenith.zls_teams add column if not exists wa_sent_at timestamptz;
alter table zenith.zls_teams add column if not exists wa_sent_by text;
alter table zenith.zls_teams add column if not exists email_sent_at timestamptz;

alter table zenith.zls_groups add column if not exists full_notified_at timestamptz;

alter table zenith.zls_settings add column if not exists admin_email text;

select zenith.apply_app_role_grants();
