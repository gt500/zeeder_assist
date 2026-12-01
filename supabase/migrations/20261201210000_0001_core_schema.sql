-- Zeeder Assist 0001: core schema.
-- Manual lead capture for sales agents (walk-in, event, inbound call, other). Multi-tenant, industry-agnostic.
-- Every table is tenant-scoped and protected by RLS. Agents see their own leads; managers and admins see the tenant's.

-- ── helpers ────────────────────────────────────────────────────────────────────────────────────
-- South African numbers to E.164 (082... / 2782... / +2782... -> +2782...). Anything else is returned cleaned, unchanged.
create or replace function normalize_phone(p text) returns text
language sql immutable as $$
  select case
    when p is null then ''
    when regexp_replace(p, '[\s\-()]', '', 'g') ~ '^0[0-9]{9}$' then '+27' || substr(regexp_replace(p, '[\s\-()]', '', 'g'), 2)
    when regexp_replace(p, '[\s\-()]', '', 'g') ~ '^27[0-9]{9}$' then '+' || regexp_replace(p, '[\s\-()]', '', 'g')
    else regexp_replace(p, '[\s\-()]', '', 'g')
  end
$$;

-- ── tenants ────────────────────────────────────────────────────────────────────────────────────
create table tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,40}$'),
  preset text not null default 'general' check (preset in ('dealership', 'general')),
  interest_label text not null default 'Interested in',        -- "Vehicle interested in", "Treatment", "Product"
  show_trade_in boolean not null default false,                -- dealerships switch this on
  privacy_policy_url text,
  privacy_policy_version text not null default 'v1',
  whatsapp_optin_enabled boolean not null default true,        -- the separate "contact me on WhatsApp" tick
  push_enabled boolean not null default false,                 -- send saved leads on to Zeeder Leads / Engage
  created_at timestamptz not null default now()
);

create table branches (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  name text not null,
  active boolean not null default true,
  unique (tenant_id, name)
);

-- One row per login. role: agent = own leads; manager = whole tenant, export, reassign; admin = manager + settings and users.
create table tenant_users (
  user_id uuid not null references auth.users(id) on delete cascade,
  tenant_id uuid not null references tenants(id) on delete cascade,
  branch_id uuid references branches(id) on delete set null,
  role text not null check (role in ('agent', 'manager', 'admin')),
  display_name text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (user_id, tenant_id)
);
create index tenant_users_user_idx on tenant_users (user_id) where active;

-- Configurable dropdowns per tenant: sources, outcomes and interests (models, treatments, products).
create table tenant_options (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  kind text not null check (kind in ('source', 'outcome', 'interest')),
  label text not null,
  requires_specify boolean not null default false,   -- "Other": the agent must say what
  lane_tag text,                                      -- sources only: "Manual - Walk-in", used for reporting
  sort int not null default 0,
  active boolean not null default true,
  unique (tenant_id, kind, label)
);

-- ── leads ──────────────────────────────────────────────────────────────────────────────────────
create table leads (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  branch_id uuid references branches(id) on delete set null,
  agent_user_id uuid not null references auth.users(id),
  name text not null check (length(trim(name)) > 0),
  surname text not null check (length(trim(surname)) > 0),
  phone text not null,
  phone_e164 text generated always as (normalize_phone(phone)) stored,
  email text check (email is null or email ~* '^[^\s@]+@[^\s@]+\.[a-z]{2,}$'),
  interest_option_id uuid references tenant_options(id),
  interest_other text,
  trade_in_details text,
  source_option_id uuid not null references tenant_options(id),
  source_other text,
  outcome_option_id uuid not null references tenant_options(id),
  outcome_other text,
  notes text,
  capture_method text not null default 'manual' check (capture_method = 'manual'),
  lane_tag text not null,                              -- copied from the source option at save time
  duplicate_of uuid references leads(id),
  duplicate_reason text,
  -- POPIA: storing and following up. Required to save.
  popia_consent_at timestamptz not null,
  privacy_policy_version text not null,
  -- WhatsApp contact is a separate, optional opt-in. Only leads with this set may be pushed to Engage.
  whatsapp_opt_in boolean not null default false,
  whatsapp_opt_in_at timestamptz,
  push_status text not null default 'not_requested' check (push_status in ('not_requested', 'pending', 'sent', 'failed')),
  push_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (not whatsapp_opt_in or whatsapp_opt_in_at is not null)
);
create index leads_tenant_created_idx on leads (tenant_id, created_at desc);
create index leads_agent_idx on leads (agent_user_id, created_at desc);
create index leads_phone_idx on leads (tenant_id, phone_e164);
create index leads_email_idx on leads (tenant_id, lower(email)) where email is not null;

-- ── audit log ──────────────────────────────────────────────────────────────────────────────────
create table audit_log (
  id bigint generated always as identity primary key,
  tenant_id uuid not null,
  user_id uuid,
  action text not null,           -- create, update, export, reassign, ...
  entity text not null,
  entity_id uuid,
  meta jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index audit_log_tenant_idx on audit_log (tenant_id, created_at desc);

-- ── access helpers ─────────────────────────────────────────────────────────────────────────────
create or replace function my_tenant_ids() returns setof uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select tenant_id from tenant_users where user_id = auth.uid() and active
$$;

create or replace function my_manager_tenant_ids() returns setof uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select tenant_id from tenant_users where user_id = auth.uid() and active and role in ('manager', 'admin')
$$;

create or replace function my_admin_tenant_ids() returns setof uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select tenant_id from tenant_users where user_id = auth.uid() and active and role = 'admin'
$$;

-- ── row level security ─────────────────────────────────────────────────────────────────────────
alter table tenants enable row level security;
alter table branches enable row level security;
alter table tenant_users enable row level security;
alter table tenant_options enable row level security;
alter table leads enable row level security;
alter table audit_log enable row level security;

create policy tenants_select on tenants for select using (id in (select my_tenant_ids()));
create policy tenants_update_admin on tenants for update
  using (id in (select my_admin_tenant_ids())) with check (id in (select my_admin_tenant_ids()));

create policy branches_select on branches for select using (tenant_id in (select my_tenant_ids()));
create policy branches_write_admin on branches for all
  using (tenant_id in (select my_admin_tenant_ids())) with check (tenant_id in (select my_admin_tenant_ids()));

create policy tenant_users_select on tenant_users for select using (tenant_id in (select my_tenant_ids()));
create policy tenant_users_write_admin on tenant_users for all
  using (tenant_id in (select my_admin_tenant_ids())) with check (tenant_id in (select my_admin_tenant_ids()));

create policy options_select on tenant_options for select using (tenant_id in (select my_tenant_ids()));
create policy options_write_admin on tenant_options for all
  using (tenant_id in (select my_admin_tenant_ids())) with check (tenant_id in (select my_admin_tenant_ids()));

-- Agents: their own leads. Managers and admins: the whole tenant.
create policy leads_select on leads for select using (
  tenant_id in (select my_manager_tenant_ids())
  or (tenant_id in (select my_tenant_ids()) and agent_user_id = auth.uid())
);
-- An agent creates a lead as themselves, in their own tenant. Consent is also enforced by the NOT NULL columns.
create policy leads_insert on leads for insert with check (
  tenant_id in (select my_tenant_ids()) and agent_user_id = auth.uid()
);
create policy leads_update on leads for update
  using (tenant_id in (select my_manager_tenant_ids()) or (tenant_id in (select my_tenant_ids()) and agent_user_id = auth.uid()))
  with check (tenant_id in (select my_manager_tenant_ids()) or (tenant_id in (select my_tenant_ids()) and agent_user_id = auth.uid()));
-- No delete policy: leads are never deleted through the app.

-- The audit log is read by managers and never written directly; triggers and the SECURITY DEFINER function below write it.
create policy audit_select_manager on audit_log for select using (tenant_id in (select my_manager_tenant_ids()));

-- ── audit triggers ─────────────────────────────────────────────────────────────────────────────
create or replace function audit_lead_change() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    insert into audit_log (tenant_id, user_id, action, entity, entity_id, meta)
    values (new.tenant_id, auth.uid(), 'create', 'lead', new.id, jsonb_build_object('lane_tag', new.lane_tag));
  else
    new.updated_at := now();
    insert into audit_log (tenant_id, user_id, action, entity, entity_id, meta)
    values (new.tenant_id, auth.uid(), case when new.agent_user_id <> old.agent_user_id then 'reassign' else 'update' end, 'lead', new.id,
            jsonb_build_object('changed', (select coalesce(jsonb_agg(key), '[]'::jsonb) from jsonb_each(to_jsonb(new)) n
                                           where to_jsonb(old) -> n.key is distinct from n.value and n.key <> 'updated_at')));
  end if;
  return new;
end $$;
create trigger leads_audit_ins after insert on leads for each row execute function audit_lead_change();
create trigger leads_audit_upd before update on leads for each row execute function audit_lead_change();

-- Managers log a CSV export through this; the app calls it when it builds the file.
create or replace function log_export(p_tenant uuid, p_rows int, p_filters jsonb default '{}') returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_tenant not in (select my_manager_tenant_ids()) then raise exception 'not allowed'; end if;
  insert into audit_log (tenant_id, user_id, action, entity, meta)
  values (p_tenant, auth.uid(), 'export', 'lead', jsonb_build_object('rows', p_rows, 'filters', p_filters));
end $$;

-- ── duplicate check ────────────────────────────────────────────────────────────────────────────
-- Before saving, the app asks whether this cell or email is already in the tenant. Returns only enough to show a
-- warning (an agent may not see other agents' full leads). Managers can open the full lead through the normal policy.
create or replace function find_duplicates(p_tenant uuid, p_phone text, p_email text)
returns table (lead_id uuid, name text, surname text, created_at timestamptz, agent_name text, own_lead boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  select l.id, l.name, l.surname, l.created_at, tu.display_name, l.agent_user_id = auth.uid()
  from leads l
  left join tenant_users tu on tu.user_id = l.agent_user_id and tu.tenant_id = l.tenant_id
  where l.tenant_id = p_tenant
    and p_tenant in (select my_tenant_ids())
    and ((normalize_phone(p_phone) <> '' and l.phone_e164 = normalize_phone(p_phone))
      or (coalesce(p_email, '') <> '' and lower(l.email) = lower(p_email)))
  order by l.created_at desc
  limit 5
$$;

-- ── presets ────────────────────────────────────────────────────────────────────────────────────
-- A new tenant starts from a preset; an admin then edits the lists. Sources and outcomes follow the BAIC brief.
create or replace function apply_preset(p_tenant uuid, p_preset text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into tenant_options (tenant_id, kind, label, requires_specify, lane_tag, sort) values
    (p_tenant, 'source', 'Walk-in', false, 'Manual - Walk-in', 1),
    (p_tenant, 'source', 'Event', false, 'Manual - Event', 2),
    (p_tenant, 'source', 'Inbound call on landline', false, 'Manual - Inbound', 3),
    (p_tenant, 'source', 'Other', true, 'Manual - Other', 4),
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
-- Only platform tooling (service role) may apply a preset.
revoke execute on function apply_preset(uuid, text) from public, anon, authenticated;
revoke execute on function find_duplicates(uuid, text, text) from public, anon;
revoke execute on function log_export(uuid, int, jsonb) from public, anon;
