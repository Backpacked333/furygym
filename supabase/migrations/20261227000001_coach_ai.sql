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
