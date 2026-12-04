-- International cell numbers. South African numbers still normalise from local formats (see normalize_phone); any other
-- country is accepted when it arrives in E.164 (+ country code, 8-15 digits). Only the validation in capture_lead_internal
-- changes. Patched in place so the rest of the function (visit, push queue, duplicates) is untouched.
do $$
declare
  v_def text := pg_get_functiondef('public.capture_lead_internal(uuid,uuid,text,jsonb)'::regprocedure);
  v_old text := $q$if v_phone !~ '^\+27[0-9]{9}$' then raise exception 'a valid South African cell number is required'; end if;$q$;
  v_new text := $q$if not ((v_phone like '+27%' and v_phone ~ '^\+27[0-9]{9}$') or (v_phone not like '+27%' and v_phone ~ '^\+[1-9][0-9]{7,14}$')) then raise exception 'a valid cell number is required (international numbers need the country code, like +1 555 123 4567)'; end if;$q$;
begin
  if position(v_old in v_def) = 0 then
    if position('international numbers need the country code' in v_def) > 0 then return; end if;  -- already applied
    raise exception 'capture_lead_internal does not contain the expected phone check';
  end if;
  execute replace(v_def, v_old, v_new);
end $$;
