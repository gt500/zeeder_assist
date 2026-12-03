-- ── automatic dealership link to Zeeder Leads (OVG Web) ────────────────────────────────────────────────────
-- The handoff is on for every dealership by default. The first push finds the OVG Web tenant by name and stores its id
-- in tenants.ovg_tenant_id (nobody types it). A dealership with no OVG Web tenant is shown as 'unlinked', not as a failure,
-- and its visits are delivered once the OVG Web tenant exists.
alter table tenants alter column push_enabled set default true;
update tenants set push_enabled = true where not push_enabled;

alter table lead_visits drop constraint if exists lead_visits_push_status_check;
alter table lead_visits add constraint lead_visits_push_status_check
  check (push_status in ('not_requested', 'pending', 'sent', 'failed', 'unlinked'));
alter table leads drop constraint if exists leads_push_status_check;
alter table leads add constraint leads_push_status_check
  check (push_status in ('not_requested', 'pending', 'sent', 'failed', 'unlinked'));

alter table lead_visits add column push_last_attempt_at timestamptz;
drop index if exists lead_visits_push_idx;
create index lead_visits_push_idx on lead_visits (created_at) where push_status in ('pending', 'failed', 'unlinked');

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
  v_visit uuid;
  v_push boolean;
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
          v_out.id, nullif(trim(p_payload ->> 'outcome_other'), ''), v_src.lane_tag, nullif(trim(p_payload ->> 'notes'), ''))
  returning id into v_visit;

  -- Every capture is queued for the handoff to Zeeder Leads when the dealership has it switched on. The OVG Web tenant
  -- is found automatically on the first push (by name) and stored in ovg_tenant_id; nobody enters it.
  v_push := v_t.push_enabled;
  if v_push then
    update lead_visits set push_status = 'pending' where id = v_visit;
    update leads set push_status = 'pending', push_error = null where id = v_lead.id returning * into v_lead;
  end if;

  return jsonb_build_object('visit_id', v_visit, 'push', v_push, 'lead_id', v_lead.id, 'is_new', v_new, 'is_repeat', not v_new, 'visit_count', v_lead.visit_count,
                            'whatsapp_opt_in', v_lead.whatsapp_opt_in, 'push_status', v_lead.push_status);
end $$;

revoke execute on function capture_lead_internal(uuid, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function capture_lead_internal(uuid, uuid, text, jsonb) to service_role;
