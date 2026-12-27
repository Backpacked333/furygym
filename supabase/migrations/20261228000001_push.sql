-- Push notifications: a waitlist place opened, the gym cancelled a class, a coach replied.
-- Triggers put a row in push_queue for each of the athlete's phones. Once a minute a job calls the
-- website's /api/push/send, which claims rows, sends them to Apple and records the result.

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

alter table public.profiles
  add column push_waitlist boolean not null default true,
  add column push_cancelled boolean not null default true,
  add column push_replies boolean not null default true;

-- One row per phone. A phone belongs to whoever signed in on it last.
create table public.push_devices (
  token text primary key check (token ~ '^[0-9a-f]{64,200}$'),
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- Apple runs a separate service for builds installed straight from Xcode.
  sandbox boolean not null default false,
  registered_at timestamptz not null default now()
);
create index push_devices_user on public.push_devices (user_id, registered_at);

create table public.push_queue (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  token text not null references public.push_devices (token) on delete cascade,
  kind text not null check (kind in ('waitlist', 'cancelled', 'reply')),
  booking_id uuid references public.bookings (id) on delete cascade,
  feedback_id uuid references public.coach_feedback (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  attempts int not null default 0,
  claimed_at timestamptz,
  done_at timestamptz,
  -- 'sent', 'skipped' (no longer true or wanted), or what Apple said the last time it failed.
  result text,
  check ((kind = 'reply') = (feedback_id is not null) and (kind <> 'reply') = (booking_id is not null))
);
create index push_queue_waiting on public.push_queue (created_at) where done_at is null;
create index push_queue_token on public.push_queue (token);
create index push_queue_user on public.push_queue (user_id);
create index push_queue_booking on public.push_queue (booking_id);
create index push_queue_feedback on public.push_queue (feedback_id);

-- No policies: the app uses the two functions below, and only the server reads either table.
alter table public.push_devices enable row level security;
alter table public.push_queue enable row level security;
grant all on public.push_devices, public.push_queue to service_role;

-- ---------------------------------------------------------------------------------------------
-- The phone
-- ---------------------------------------------------------------------------------------------
create function public.register_push_device(p_token text, p_sandbox boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  insert into public.push_devices (token, user_id, sandbox) values (lower(p_token), v_uid, p_sandbox)
    on conflict (token) do update set user_id = excluded.user_id, sandbox = excluded.sandbox, registered_at = now();
  -- Nobody carries more than a few phones; without a cap one account could queue without end.
  delete from public.push_devices where token in (
    select d.token from public.push_devices d where d.user_id = v_uid
    order by d.registered_at desc, d.token offset 5);
end $$;

create function public.remove_push_device(p_token text)
returns void language sql security definer set search_path = '' as $$
  delete from public.push_devices where token = lower(p_token) and user_id = (select auth.uid());
$$;

revoke all on function public.register_push_device(text, boolean), public.remove_push_device(text) from public, anon;
grant execute on function public.register_push_device(text, boolean), public.remove_push_device(text) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- What puts a notification in the queue
-- ---------------------------------------------------------------------------------------------
create function private.queue_push(p_user uuid, p_kind text, p_booking uuid, p_feedback uuid, p_expires timestamptz)
returns void language sql security definer set search_path = '' as $$
  insert into public.push_queue (user_id, token, kind, booking_id, feedback_id, expires_at)
  select p_user, d.token, p_kind, p_booking, p_feedback, p_expires
  from public.push_devices d
  where d.user_id = p_user
    and p_expires > now()
    -- Someone who did it themselves is looking at the result already.
    and p_user is distinct from (select auth.uid())
  -- A phone removed at this moment is left out, rather than failing the booking.
  for key share of d;
$$;

create function private.booking_push()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.queue_push(new.user_id, tg_argv[0], new.id, null, s.starts_at)
    from public.class_sessions s where s.id = new.session_id;
  return null;
end $$;
create trigger booking_push_waitlist after update of status on public.bookings
  for each row when (old.status = 'waitlisted' and new.status = 'booked')
  execute function private.booking_push('waitlist');
create trigger booking_push_cancelled after update of class_cancelled on public.bookings
  for each row when (new.class_cancelled and not old.class_cancelled)
  execute function private.booking_push('cancelled');

create function private.feedback_push()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.queue_push(l.user_id, 'reply', null, new.id, now() + interval '2 days')
    from public.workout_logs l where l.id = new.log_id;
  return null;
end $$;
create trigger coach_feedback_push after insert on public.coach_feedback
  for each row execute function private.feedback_push();

-- ---------------------------------------------------------------------------------------------
-- Sending (service role only)
-- ---------------------------------------------------------------------------------------------
-- Rows a sender may take now. One that was taken but never finished comes back after five minutes.
create function private.push_due(p_row public.push_queue)
returns boolean language sql stable set search_path = '' as $$
  select p_row.done_at is null and p_row.attempts < 3 and p_row.expires_at > now()
    and (p_row.claimed_at is null or p_row.claimed_at < now() - interval '5 minutes');
$$;

-- Still true, still wanted, and the phone is still this athlete's.
create function private.push_current(p_row public.push_queue)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.push_devices d join public.profiles p on p.id = d.user_id
    where d.token = p_row.token and d.user_id = p_row.user_id
      and case p_row.kind
        when 'waitlist' then p.push_waitlist and exists (
          select 1 from public.bookings b join public.class_sessions s on s.id = b.session_id
          where b.id = p_row.booking_id and b.status = 'booked' and s.status = 'scheduled' and s.starts_at > now())
        when 'cancelled' then p.push_cancelled and exists (
          select 1 from public.bookings b join public.class_sessions s on s.id = b.session_id
          where b.id = p_row.booking_id and b.class_cancelled and s.status = 'cancelled' and s.starts_at > now())
        else p.push_replies
      end);
$$;

create function public.claim_push(p_limit int default 25)
returns table (
  id uuid, token text, sandbox boolean, kind text, expires_at timestamptz, timezone text,
  session_id uuid, class_title text, starts_at timestamptz,
  log_id uuid, workout_title text,
  -- Two notifications about the same booking replace each other on the phone.
  subject_id uuid
)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_ids uuid[];
begin
  loop
    -- Two senders never take the same row: the second skips what the first has locked.
    select array_agg(due.id) into v_ids from (
      select q.id from public.push_queue q where q.done_at is null and private.push_due(q)
      order by q.created_at, q.id limit greatest(p_limit, 0) for update skip locked) due;
    exit when v_ids is null;

    update public.push_queue q set done_at = now(), result = 'skipped'
      where q.id = any (v_ids) and not private.push_current(q);
    update public.push_queue q set claimed_at = now(), attempts = q.attempts + 1
      where q.id = any (v_ids) and q.done_at is null;
    -- When all of them were skipped, look further: an empty answer tells the sender it is finished.
    exit when found;
  end loop;

  return query
    select q.id, q.token, d.sandbox, q.kind, q.expires_at, g.timezone,
      s.id, s.title, s.starts_at, l.id, w.title, coalesce(q.booking_id, q.feedback_id)
    from public.push_queue q
    join public.push_devices d on d.token = q.token
    left join public.bookings b on b.id = q.booking_id
    left join public.class_sessions s on s.id = b.session_id
    left join public.coach_feedback f on f.id = q.feedback_id
    left join public.workout_logs l on l.id = f.log_id
    left join public.workouts w on w.id = l.workout_id
    join public.gyms g on g.id = coalesce(s.gym_id, l.gym_id)
    where q.id = any (v_ids) and q.done_at is null
    order by q.created_at, q.id;
end $$;

-- Asked for each item with the connection to Apple already open, because a phone can change hands,
-- or the news stop being true, in the moments since it was claimed. False means do not send.
create function public.confirm_push(p_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.push_queue q set done_at = now(), result = 'skipped'
    where q.id = p_id and q.done_at is null and not private.push_current(q);
  -- No row at all when the phone was signed out, which takes its queue with it.
  return exists (select 1 from public.push_queue q where q.id = p_id and q.done_at is null);
end $$;

-- p_result: 'sent', 'gone' when Apple says the phone no longer has the app, or what went wrong.
create function public.finish_push(p_id uuid, p_result text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_row public.push_queue;
begin
  update public.push_queue set result = p_result, done_at = case when p_result = 'sent' then now() end
    where id = p_id returning * into v_row;
  -- Unless the app has registered again since, in which case the answer was about the past.
  if p_result = 'gone' then
    delete from public.push_devices where token = v_row.token and registered_at <= v_row.claimed_at;
  end if;
end $$;

revoke all on function public.claim_push(int), public.confirm_push(uuid), public.finish_push(uuid, text) from public, anon, authenticated;
grant execute on function public.claim_push(int), public.confirm_push(uuid), public.finish_push(uuid, text) to service_role;

-- ---------------------------------------------------------------------------------------------
-- The job. It does nothing until both secrets exist in Supabase Vault (docs/launch-checklist.md).
-- ---------------------------------------------------------------------------------------------
create function private.run_push()
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_site text := (select decrypted_secret from vault.decrypted_secrets where name = 'push_site_url');
  v_secret text := (select decrypted_secret from vault.decrypted_secrets where name = 'push_secret');
begin
  if v_site is null or v_secret is null then return; end if;
  if not exists (select 1 from public.push_queue q where q.done_at is null and private.push_due(q)) then return; end if;
  perform net.http_post(
    url := rtrim(v_site, '/') || '/api/push/send',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_secret),
    timeout_milliseconds := 30000);
end $$;

revoke all on function
  private.queue_push(uuid, text, uuid, uuid, timestamptz), private.booking_push(), private.feedback_push(),
  private.push_due(public.push_queue), private.push_current(public.push_queue), private.run_push()
  from public, anon, authenticated;

select cron.schedule('send-push', '* * * * *', 'select private.run_push()');
-- A week of history is enough to see what went wrong. pg_cron never clears its own.
select cron.schedule('clean-push', '17 9 * * *', $$
  delete from public.push_queue where created_at < now() - interval '7 days';
  delete from cron.job_run_details where end_time < now() - interval '7 days';
$$);
