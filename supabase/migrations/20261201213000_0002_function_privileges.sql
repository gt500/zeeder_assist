-- 0002: tighten function privileges flagged by the Supabase security advisor.
-- Signed-out users get no helper functions; the audit trigger function is never callable directly;
-- normalize_phone gets a fixed search path. Signed-in users keep the helpers their row level security needs.
alter function normalize_phone(text) set search_path = public, pg_temp;

revoke execute on function audit_lead_change() from public, anon, authenticated;
revoke execute on function my_tenant_ids() from public, anon;
revoke execute on function my_manager_tenant_ids() from public, anon;
revoke execute on function my_admin_tenant_ids() from public, anon;
revoke execute on function find_duplicates(uuid, text, text) from public, anon;
revoke execute on function log_export(uuid, int, jsonb) from public, anon;
grant execute on function my_tenant_ids() to authenticated;
grant execute on function my_manager_tenant_ids() to authenticated;
grant execute on function my_admin_tenant_ids() to authenticated;
grant execute on function find_duplicates(uuid, text, text) to authenticated;
grant execute on function log_export(uuid, int, jsonb) to authenticated;
