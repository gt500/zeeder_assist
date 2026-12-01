-- 0003: one person = one lead per tenant, repeat visits are logged as visits, QR self-registration.
-- Why: a second walk-in (or a person already known from an ad) must never create a second lead or restart anyone's
-- nurture. The stable identifier is (tenant, normalised cell number). Repeats add a visit; they do not re-introduce the lead.

-- ── QR self-registration: each tenant has a secret token in its QR link; no agent is involved ──────────────
alter table tenants add column qr_token text not null default replace(gen_random_uuid()::text, '-', '') unique;
alter table tenants add column qr_enabled boolean not null default true;

alter table leads alter column agent_user_id drop not null;
alter table leads drop constraint leads_capture_method_check;
alter table leads add constraint leads_capture_method_check check (capture_method in ('manual', 'qr'));
alter table leads add column visit_count int not null default 1;
alter table leads add column last_visit_at timestamptz not null default now();
-- The identifier. Two leads for the same number in one tenant cannot exist.
create unique index leads_identity_uidx on leads (tenant_id, phone_e164);
drop index leads_phone_idx;

-- Leads are written only through capture_lead(), which validates consent and logs the visit.
drop policy leads_insert on leads;

-- ── every capture, first or repeat, is a visit ─────────────────────────────────────────────────────────────
create table lead_visits (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  lead_id uuid not null references leads(id) on delete cascade,
  agent_user_id uuid references auth.users(id),
  branch_id uuid references branches(id) on delete set null,
  capture_method text not null check (capture_method in ('manual', 'qr')),
  source_option_id uuid not null references tenant_options(id),
  source_other text,
  outcome_option_id uuid references tenant_options(id),
  outcome_other text,
  lane_tag text not null,
  notes text,
  created_at timestamptz not null default now()
);
create index lead_visits_lead_idx on lead_visits (lead_id, created_at desc);
create index lead_visits_tenant_idx on lead_visits (tenant_id, created_at desc);
alter table lead_visits enable row level security;
create policy visits_select on lead_visits for select using (
  tenant_id in (select my_manager_tenant_ids())
  or (tenant_id in (select my_tenant_ids()) and agent_user_id = auth.uid())
);
-- No insert/update/delete policy: visits are written only by capture_lead().

-- ── QR source and presets ──────────────────────────────────────────────────────────────────────────────────
create or replace function apply_preset(p_tenant uuid, p_preset text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into tenant_options (tenant_id, kind, label, requires_specify, lane_tag, sort) values
    (p_tenant, 'source', 'Walk-in', false, 'Manual - Walk-in', 1),
    (p_tenant, 'source', 'Event', false, 'Manual - Event', 2),
    (p_tenant, 'source', 'Inbound call on landline', false, 'Manual - Inbound', 3),
    (p_tenant, 'source', 'Other', true, 'Manual - Other', 4),
    (p_tenant, 'source', 'QR self-registration', false, 'QR - Self-registered', 5),
    (p_tenant, 'outcome', 'Lead captured - pending', false, null, 1),
    (p_tenant, 'outcome', 'Callback requested', false, null, 3),
    (p_tenant, 'outcome', 'Not interested', false, null, 5),
    (p_tenant, 'outcome', 'Sale closed', false, null, 6),
    (p_tenant, 'outcome', 'Other', true, null, 7),
    (p_tenant, 'interest', 'Unknown', false, null, 98),
    (p_tenant, 'interest', 'Other', true, null, 99)
  on conflict do nothing;
  if p_preset = 'dealership' then
    insert into tenant_options (tenant_id, kind, label, sort) values
      (p_tenant, 'outcome', 'Test drive booked', 2),
      (p_tenant, 'outcome', 'Quote requested', 4)
    on conflict do nothing;
    update tenants set interest_label = 'Vehicle interested in', show_trade_in = true, preset = 'dealership' where id = p_tenant;
  end if;
end $$;
revoke execute on function apply_preset(uuid, text) from public, anon, authenticated;

-- ── capture_lead: the single write path ────────────────────────────────────────────────────────────────────
-- Internal. Creates the lead, or, when the number is already known in this tenant, logs a repeat visit and fills in
-- details the lead was missing. Never creates a second lead. Returns is_new / is_repeat so callers know whether the
-- downstream system (OVG / Engage) has seen this person before (it must not be introduced to them again).
-- p_agent is null for QR self-registration.
create or replace function capture_lead_internal(p_tenant uuid, p_agent uuid, p_method text, p_payload jsonb)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_t tenants%rowtype;
  v_phone text := normalize_phone(p_payload ->> 'phone');
  v_src tenant_options%rowtype;
  v_out tenant_options%rowtype;
  v_lead leads%rowtype;
  v_new boolean := false;
  v_wa boolean := coalesce((p_payload ->> 'whatsapp_opt_in')::boolean, false);
  v_branch uuid := nullif(p_payload ->> 'branch_id', '')::uuid;
begin
  select * into v_t from tenants where id = p_tenant;
  if not found then raise exception 'unknown tenant'; end if;
  if not coalesce((p_payload ->> 'popia_consent')::boolean, false) then raise exception 'POPIA consent is required'; end if;
  if length(trim(coalesce(p_payload ->> 'name', ''))) = 0 or length(trim(coalesce(p_payload ->> 'surname', ''))) = 0 then
    raise exception 'name and surname are required'; end if;
  if v_phone !~ '^\+27[0-9]{9}$' then raise exception 'a valid South African cell number is required'; end if;

  select * into v_src from tenant_options where id = (p_payload ->> 'source_option_id')::uuid and tenant_id = p_tenant and kind = 'source' and active;
  if not found then raise exception 'unknown source'; end if;
  if v_src.requires_specify and length(trim(coalesce(p_payload ->> 'source_other', ''))) = 0 then raise exception 'please specify the source'; end if;
  if p_payload ->> 'outcome_option_id' is not null then
    select * into v_out from tenant_options where id = (p_payload ->> 'outcome_option_id')::uuid and tenant_id = p_tenant and kind = 'outcome' and active;
    if not found then raise exception 'unknown outcome'; end if;
    if v_out.requires_specify and length(trim(coalesce(p_payload ->> 'outcome_other', ''))) = 0 then raise exception 'please specify the outcome'; end if;
  elsif p_method = 'manual' then raise exception 'outcome is required';
  else
    select * into v_out from tenant_options where tenant_id = p_tenant and kind = 'outcome' and active order by sort limit 1;
  end if;

  select * into v_lead from leads where tenant_id = p_tenant and phone_e164 = v_phone for update;
  if not found then
    insert into leads (tenant_id, branch_id, agent_user_id, name, surname, phone, email, interest_option_id, interest_other,
                       trade_in_details, source_option_id, source_other, outcome_option_id, outcome_other, notes, capture_method,
                       lane_tag, popia_consent_at, privacy_policy_version, whatsapp_opt_in, whatsapp_opt_in_at)
    values (p_tenant, v_branch, p_agent, trim(p_payload ->> 'name'), trim(p_payload ->> 'surname'), v_phone,
            nullif(lower(trim(p_payload ->> 'email')), ''), nullif(p_payload ->> 'interest_option_id', '')::uuid,
            nullif(trim(p_payload ->> 'interest_other'), ''), nullif(trim(p_payload ->> 'trade_in_details'), ''),
            v_src.id, nullif(trim(p_payload ->> 'source_other'), ''), v_out.id, nullif(trim(p_payload ->> 'outcome_other'), ''),
            nullif(trim(p_payload ->> 'notes'), ''), p_method, v_src.lane_tag, now(), v_t.privacy_policy_version,
            v_wa, case when v_wa then now() end)
    returning * into v_lead;
    v_new := true;
  else
    -- Repeat: same person. Fill blanks, record the newer outcome, never overwrite what is already known, never restart anything.
    update leads set
      email = coalesce(email, nullif(lower(trim(p_payload ->> 'email')), '')),
      interest_option_id = coalesce(interest_option_id, nullif(p_payload ->> 'interest_option_id', '')::uuid),
      interest_other = coalesce(interest_other, nullif(trim(p_payload ->> 'interest_other'), '')),
      trade_in_details = coalesce(trade_in_details, nullif(trim(p_payload ->> 'trade_in_details'), '')),
      outcome_option_id = coalesce(v_out.id, outcome_option_id),
      outcome_other = case when v_out.id is not null then nullif(trim(p_payload ->> 'outcome_other'), '') else outcome_other end,
      whatsapp_opt_in = whatsapp_opt_in or v_wa,
      whatsapp_opt_in_at = case when not whatsapp_opt_in and v_wa then now() else whatsapp_opt_in_at end,
      visit_count = visit_count + 1,
      last_visit_at = now()
    where id = v_lead.id returning * into v_lead;
  end if;

  insert into lead_visits (tenant_id, lead_id, agent_user_id, branch_id, capture_method, source_option_id, source_other,
                           outcome_option_id, outcome_other, lane_tag, notes)
  values (p_tenant, v_lead.id, p_agent, v_branch, p_method, v_src.id, nullif(trim(p_payload ->> 'source_other'), ''),
          v_out.id, nullif(trim(p_payload ->> 'outcome_other'), ''), v_src.lane_tag, nullif(trim(p_payload ->> 'notes'), ''));

  return jsonb_build_object('lead_id', v_lead.id, 'is_new', v_new, 'is_repeat', not v_new, 'visit_count', v_lead.visit_count,
                            'whatsapp_opt_in', v_lead.whatsapp_opt_in, 'push_status', v_lead.push_status);
end $$;
revoke execute on function capture_lead_internal(uuid, uuid, text, jsonb) from public, anon, authenticated;

-- Signed-in agent / manager entry point: the tenant must be one they belong to, and the agent is always themselves.
create or replace function capture_lead(p_tenant uuid, p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_tenant not in (select my_tenant_ids()) then raise exception 'not allowed'; end if;
  return capture_lead_internal(p_tenant, auth.uid(), 'manual', p_payload);
end $$;
revoke execute on function capture_lead(uuid, jsonb) from public, anon;
grant execute on function capture_lead(uuid, jsonb) to authenticated;

-- ── find_duplicates now returns the one known lead (same identifier) ───────────────────────────────────────
drop function if exists find_duplicates(uuid, text, text);
create or replace function find_duplicates(p_tenant uuid, p_phone text)
returns table (lead_id uuid, name text, surname text, first_seen timestamptz, visit_count int, agent_name text, own_lead boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  select l.id, l.name, l.surname, l.created_at, l.visit_count, tu.display_name, l.agent_user_id = auth.uid()
  from leads l
  left join tenant_users tu on tu.user_id = l.agent_user_id and tu.tenant_id = l.tenant_id
  where l.tenant_id = p_tenant and p_tenant in (select my_tenant_ids()) and l.phone_e164 = normalize_phone(p_phone)
$$;
revoke execute on function find_duplicates(uuid, text) from public, anon;
grant execute on function find_duplicates(uuid, text) to authenticated;

-- ── QR page needs the tenant's public form settings, by token, and nothing else ────────────────────────────
create or replace function qr_form_config(p_token text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'tenant_id', t.id, 'name', t.name, 'interest_label', t.interest_label,
    'privacy_policy_url', t.privacy_policy_url, 'privacy_policy_version', t.privacy_policy_version,
    'whatsapp_optin_enabled', t.whatsapp_optin_enabled,
    'qr_source_id', (select o.id from tenant_options o where o.tenant_id = t.id and o.kind = 'source' and o.lane_tag = 'QR - Self-registered' and o.active limit 1),
    'interests', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'label', o.label, 'requires_specify', o.requires_specify) order by o.sort, o.label)
                           from tenant_options o where o.tenant_id = t.id and o.kind = 'interest' and o.active), '[]'::jsonb))
  from tenants t where t.qr_token = p_token and t.qr_enabled
$$;
revoke execute on function qr_form_config(text) from public, anon, authenticated;
grant execute on function capture_lead_internal(uuid, uuid, text, jsonb) to service_role;
grant execute on function qr_form_config(text) to service_role;
