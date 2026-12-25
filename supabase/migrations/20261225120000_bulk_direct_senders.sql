-- REVIEW FILE: not applied anywhere. Tells the bulk-email gate about the two admin senders that write straight to the email provider: 'broadcast'
-- and 'drip-campaign'. Legacy production backend: manual paste (merging to main deploys nothing there). This file SENDS NOTHING and enables nothing.
--
-- WHY: bulk_email_gate() answers "go ahead" for any name that is not in the bulk list, because ordinary emails must pass. The two functions refuse to send
-- while BULK_EMAIL_GATE is "on" and their name is missing here, so this comes BEFORE the switch.
--
-- WHAT IT CHANGES: two names are appended to 'bulk_templates' in bulk_email_policy() and to 'capped_templates' in fc__email_policy() (one definition of a
-- capped email). The second function is optional: where it does not exist it is skipped, not created. Each function is rebuilt from its OWN current answer:
-- the cap, the statuses, the opt-out delay and every other value stay as they are on the database it runs on, whether or not 20261222140000 was applied there. Grants are kept. Safe to run again,
-- and to be run again after any later file that rewrites either function (20261209160000, 20261222140000). Until then the two senders refuse to send.
--
-- PRECHECK (gate and policy true):
--   select to_regprocedure('public.bulk_email_gate(text, text, text)') is not null as gate, to_regprocedure('public.bulk_email_policy()') is not null as policy,
--          to_regprocedure('public.fc__email_policy()') is not null as fc;                    -- fc may be false
--   select public.bulk_email_policy();                                                     -- keep this answer: only bulk_templates may differ afterwards
--
-- POSTCHECK:
--   select public.bulk_email_policy() -> 'bulk_templates' ?& array['broadcast', 'drip-campaign'] as listed, public.bulk_email_policy() -> 'cap_days' as cap_days;   -- true, 30
--   select public.bulk_email_gate('', 'broadcast', null);                                  -- 'no_email': the gate now answers for it
--
-- ROLLBACK (turn BULK_EMAIL_GATE off first): run the block below again with the marked line replaced by
--   select coalesce(jsonb_agg(x), '[]'::jsonb) into v_list from jsonb_array_elements_text(v_policy -> v_key) x where x <> all (v_names);

do $bulk$
declare
  v_names constant text[] := array['broadcast', 'drip-campaign'];   -- direct bulk senders. Keep in step with DIRECT_BULK_TEMPLATES in _shared/bulkDirectSend.ts.
  v_fn text; v_key text; v_policy jsonb; v_list jsonb;
begin
  for v_fn, v_key in values ('bulk_email_policy', 'bulk_templates'), ('fc__email_policy', 'capped_templates')
  loop
    if v_fn = 'fc__email_policy' and to_regprocedure('public.fc__email_policy()') is null then
      raise notice 'The Founding Circle email policy is not on this database: nothing to add there.';
      continue;
    end if;
    execute format('select public.%I()', v_fn) into v_policy;
    if jsonb_typeof(v_policy -> v_key) is distinct from 'array' then
      raise exception 'STOPPED: public.%() has no "%" list. Nothing was changed.', v_fn, v_key;
    end if;
    select (v_policy -> v_key) || coalesce(jsonb_agg(n), '[]'::jsonb) into v_list from unnest(v_names) n where not (v_policy -> v_key) ? n;   -- marked line
    execute format('create or replace function public.%I() returns jsonb language sql immutable as $body$ select %L::jsonb $body$', v_fn, jsonb_set(v_policy, array[v_key], v_list));
  end loop;
end $bulk$;
