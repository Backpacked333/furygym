-- A notification that was sent or skipped stays that way, even when the sender did not hear back and
-- reports a failure for it afterwards. Before, that put it in the queue again.
create or replace function public.finish_push(p_id uuid, p_result text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_row public.push_queue;
begin
  update public.push_queue set result = p_result, done_at = case when p_result = 'sent' then now() end
    where id = p_id and done_at is null returning * into v_row;
  -- Unless the app has registered again since, in which case the answer was about the past.
  if p_result = 'gone' then
    delete from public.push_devices where token = v_row.token and registered_at <= v_row.claimed_at;
  end if;
end $$;
