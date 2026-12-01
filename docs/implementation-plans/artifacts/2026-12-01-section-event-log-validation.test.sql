-- NOT RUN. Review-only validation cases for an authorized schema test.
begin;

do $test$
declare
  roster text[] := array['Q1'];
  first_event jsonb := '{"t":0,"k":"visit","q":"Q1"}';
  second_event jsonb := '{"t":10,"k":"pick","q":"Q1","v":"A"}';
  prefix jsonb := jsonb_build_array(first_event);
  valid_batch jsonb := jsonb_build_array(first_event, second_event);
  regular_events jsonb;
  full_log jsonb;
  malformed jsonb;
begin
  if public.append_section_events_v1(null, valid_batch, '0', roster) is distinct from valid_batch
     or public.append_section_events_v1(prefix, valid_batch, '0', roster) is distinct from valid_batch
     or public.append_section_events_v1(valid_batch, valid_batch, '0', roster) is distinct from valid_batch
     or public.append_section_events_v1(prefix, jsonb_build_array(second_event), '1', roster) is distinct from valid_batch then
    raise exception 'Valid or retried event append was not retained exactly once';
  end if;
  if public.append_section_events_v1(prefix, jsonb_build_array(second_event), '0', roster) is not null
     or public.append_section_events_v1(prefix, jsonb_build_array(second_event), '2', roster) is not null
     or public.append_section_events_v1(valid_batch, prefix, '2', roster) is not null then
    raise exception 'Conflicting overlap, future offset or reversed time was accepted';
  end if;

  for malformed in select value from jsonb_array_elements('[
    {}, [null], [{"t":0,"k":"visit"}],
    [{"t":0,"k":"visit","q":"Q2"}], [{"t":0,"k":"visit","q":"Q1","v":"A"}],
    [{"t":0,"k":"pick","q":"Q1"}], [{"t":0,"k":"uncross","q":"Q1","v":"F"}],
    [{"t":0,"k":"cross","q":"Q1","v":4}], [{"t":"0","k":"visit","q":"Q1"}],
    [{"t":-1,"k":"visit","q":"Q1"}], [{"t":0.5,"k":"visit","q":"Q1"}],
    [{"t":9007199254740992,"k":"visit","q":"Q1"}],
    [{"t":0,"k":"start","q":"Q1"}], [{"t":0,"k":"flag","q":"Q1","extra":true}],
    [{"t":0,"k":"truncated"}]
  ]') loop
    if public.append_section_events_v1(null, malformed, '0', roster) is not null then
      raise exception 'Malformed batch accepted: %', malformed;
    end if;
  end loop;

  select jsonb_agg(first_event) into regular_events from generate_series(1, 1999);
  full_log := regular_events || '[{"t":0,"k":"truncated"}]'::jsonb;
  if public.append_section_events_v1(null, full_log, '0', roster) is distinct from full_log
     or public.append_section_events_v1(regular_events, '[{"t":0,"k":"truncated"}]', '1999', roster) is distinct from full_log then
    raise exception 'A marker did not finish the capped log';
  end if;
  if public.append_section_events_v1(null, full_log || prefix, '0', roster) is not null
     or public.append_section_events_v1(null, regular_events || prefix, '0', roster) is not null
     or public.append_section_events_v1(full_log, prefix, '2000', roster) is not null then
    raise exception 'A batch exceeded the cap or used the reserved marker position';
  end if;
end
$test$;

rollback;
