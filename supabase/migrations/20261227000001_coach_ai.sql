-- AI for coaches: import a workout from text or a photo, and draft a reply to an athlete.
-- The database holds the switch, the daily limit and a count of requests. It never holds what was
-- sent to the AI or what came back.

alter table public.gyms
  -- Drafting replies sends an athlete's results and notes to Anthropic, so an admin turns it on.
  add column ai_replies boolean not null default false,
  add column ai_daily_limit int not null default 50 check (ai_daily_limit between 0 and 1000);

create table public.ai_usage (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null,
  kind text not null check (kind in ('import', 'reply')),
  created_at timestamptz not null default now(),
  -- Null when the request failed before Anthropic reported any.
  input_tokens int check (input_tokens >= 0),
  output_tokens int check (output_tokens >= 0)
);
create index ai_usage_gym_day on public.ai_usage (gym_id, created_at);
alter table public.ai_usage enable row level security;
create policy ai_usage_staff_read on public.ai_usage for select to authenticated
  using (public.is_staff(gym_id));
-- Rows are written only by the functions below, so staff cannot reset the count.
grant select on public.ai_usage to authenticated;
grant all on public.ai_usage to service_role;

-- How many requests the gym has made today, on the gym's own clock.
create function public.ai_requests_today(p_gym uuid)
returns int language sql stable security definer set search_path = '' as $$
  select count(*)::int
  from public.ai_usage u join public.gyms g on g.id = u.gym_id
  where u.gym_id = p_gym and public.is_staff(p_gym)
    and u.created_at >= (public.gym_today(p_gym)::timestamp at time zone g.timezone);
$$;
revoke all on function public.ai_requests_today(uuid) from public, anon;
grant execute on function public.ai_requests_today(uuid) to authenticated, service_role;

-- Called before every request to Anthropic. Counts it first, so a failed request still counts, and
-- returns its id for record_ai_tokens.
create function public.claim_ai_request(p_gym uuid, p_kind text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_gym public.gyms;
  v_id uuid;
begin
  if not public.is_staff(p_gym) then raise exception 'forbidden'; end if;
  -- One claim at a time per gym: two coaches at the limit must not both get the last request.
  select * into v_gym from public.gyms where id = p_gym for no key update;
  if p_kind = 'reply' and not v_gym.ai_replies then raise exception 'ai_replies_off'; end if;
  if public.ai_requests_today(p_gym) >= v_gym.ai_daily_limit then raise exception 'ai_limit_reached'; end if;
  insert into public.ai_usage (gym_id, user_id, kind) values (p_gym, (select auth.uid()), p_kind) returning id into v_id;
  return v_id;
end $$;
revoke all on function public.claim_ai_request(uuid, text) from public, anon;
grant execute on function public.claim_ai_request(uuid, text) to authenticated, service_role;

-- What the request used. Only the person who made it, and only once.
create function public.record_ai_tokens(p_id uuid, p_input int, p_output int)
returns void language sql security definer set search_path = '' as $$
  update public.ai_usage set input_tokens = p_input, output_tokens = p_output
  where id = p_id and user_id = (select auth.uid()) and input_tokens is null;
$$;
revoke all on function public.record_ai_tokens(uuid, int, int) from public, anon;
grant execute on function public.record_ai_tokens(uuid, int, int) to authenticated, service_role;

-- Best load per exercise and rep count as it stood on a day. public.personal_records only knows the
-- best of all time, which may have come later. Row-level security decides whose lifts can be read.
create function public.lift_records_on(p_user uuid, p_exercises uuid[], p_on date)
returns table (exercise_name text, reps int, load numeric, load_unit text, performed_on date)
language sql stable security invoker set search_path = '' as $$
  select distinct on (e.exercise_id, e.reps) x.name, e.reps, e.load, e.load_unit, e.performed_on
  from public.workout_log_entries e
  join public.exercises x on x.id = e.exercise_id
  where e.user_id = p_user and e.exercise_id = any (p_exercises) and e.performed_on <= p_on
    and e.benchmark_name is null and e.load_kg > 0
  order by e.exercise_id, e.reps, e.load_kg desc, e.performed_on;
$$;
revoke all on function public.lift_records_on(uuid, uuid[], date) from public, anon;
grant execute on function public.lift_records_on(uuid, uuid[], date) to authenticated, service_role;
