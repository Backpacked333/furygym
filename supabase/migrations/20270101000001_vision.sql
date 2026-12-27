-- Camera tracking. Cameras in the gym follow members who agreed to it and note what they did: which
-- exercise, how many reps, what load, from when to when. A computer in the gym (the "box") watches
-- the cameras and sends only those notes here. No video and no picture from a camera is stored.
--
-- The rules this file enforces:
--   * Nothing is recorded about a member until they agree, to wording the gym published, and the
--     agreement can be taken back at any time, which deletes what the cameras noted.
--   * The box never learns who anyone is. It is given a session number when a member scans their
--     check-in code at the desk, and attaches what it sees to that number.
--   * What the cameras noted is an offer, not a result. It is shown to that member only, they put it
--     in their log or throw it away, and it is deleted after a few days either way.
--   * A face photo is a second, separate agreement, kept encrypted and only for finding a member
--     again once the cameras have lost them.

alter table public.gyms
  add column vision_enabled boolean not null default false,
  -- How long what the cameras noted is kept, whether or not the member used it.
  add column vision_retention_days int not null default 14 check (vision_retention_days between 1 and 90);

-- ---------------------------------------------------------------------------------------------
-- The wording members agree to. Kept apart from the liability waiver: nobody has to agree to this
-- to train, and it must never be bundled with something they do have to sign.
-- ---------------------------------------------------------------------------------------------
create table public.vision_policies (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  kind text not null check (kind in ('tracking', 'face')),
  title text not null,
  body text not null,
  version int not null,
  active boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (gym_id, kind, version)
);
create unique index vision_policies_one_active on public.vision_policies (gym_id, kind) where active;

create table public.vision_consents (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('tracking', 'face')),
  -- The exact wording that was agreed to. It cannot be deleted while an agreement points at it.
  policy_id uuid not null references public.vision_policies (id) on delete restrict,
  signed_name text not null,
  signed_at timestamptz not null default now(),
  ip_address text,
  user_agent text,
  withdrawn_at timestamptz
);
create unique index vision_consents_one_current on public.vision_consents (gym_id, user_id, kind) where withdrawn_at is null;
create index vision_consents_user on public.vision_consents (user_id);

-- ---------------------------------------------------------------------------------------------
-- The gym's side: the boxes that watch the cameras, and the places on the floor they know about
-- ---------------------------------------------------------------------------------------------
create table public.vision_devices (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 60),
  -- Only a fingerprint of the key is kept. The key itself is shown once, when the box is added.
  token_hash text not null unique,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz,
  revoked_at timestamptz
);

create table public.vision_zones (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  -- What the box calls it in its own settings, where the outline on each camera is drawn.
  slug text not null check (slug ~ '^[a-z0-9][a-z0-9-]{0,39}$'),
  name text not null check (length(btrim(name)) between 1 and 60),
  kind text not null default 'open' check (kind in ('checkin', 'rack', 'rig', 'lane', 'erg', 'station', 'open')),
  -- For a place where only one thing is done, such as a sled lane: what it is, and how heavy.
  exercise_id uuid references public.exercises (id) on delete set null,
  load_kg numeric(8, 2) check (load_kg >= 0),
  position int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (gym_id, slug)
);

-- ---------------------------------------------------------------------------------------------
-- What the cameras noted
-- ---------------------------------------------------------------------------------------------
-- One visit by one member. Its id is all the box is told about them.
create table public.vision_sessions (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  opened_at timestamptz not null default now(),
  -- Where the box should look for them: at the desk after a scan, or in the place they tapped.
  link_kind text not null default 'checkin' check (link_kind in ('checkin', 'zone')),
  link_zone_id uuid references public.vision_zones (id) on delete set null,
  link_requested_at timestamptz not null default now(),
  -- Set while the box is following them. Cleared when it loses them.
  bound_at timestamptz,
  bound_by text check (bound_by in ('checkin', 'zone', 'face')),
  ended_at timestamptz
);
create unique index vision_sessions_one_open on public.vision_sessions (gym_id, user_id) where ended_at is null;
create index vision_sessions_gym_open on public.vision_sessions (gym_id) where ended_at is null;

create table public.vision_sets (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  session_id uuid not null references public.vision_sessions (id) on delete cascade,
  -- The box's own number for this, so sending it twice stores it once.
  event_id text not null check (length(event_id) between 8 and 80),
  zone_id uuid references public.vision_zones (id) on delete set null,
  exercise_id uuid references public.exercises (id) on delete set null,
  -- What the box called the movement, for when it is not in the gym's library.
  exercise_key text not null check (exercise_key ~ '^[a-z0-9_]{1,40}$'),
  started_at timestamptz not null,
  ended_at timestamptz not null,
  reps int check (reps between 0 and 1000),
  load_kg numeric(8, 2) check (load_kg between 0 and 1000),
  distance_m numeric(10, 2) check (distance_m between 0 and 100000),
  -- How sure the box was of each, from 0 to 1. The app only fills in what it was sure of.
  exercise_confidence numeric(3, 2) check (exercise_confidence between 0 and 1),
  reps_confidence numeric(3, 2) check (reps_confidence between 0 and 1),
  load_confidence numeric(3, 2) check (load_confidence between 0 and 1),
  status text not null default 'pending' check (status in ('pending', 'used', 'dismissed')),
  created_at timestamptz not null default now(),
  unique (session_id, event_id),
  check (ended_at >= started_at and ended_at - started_at <= interval '4 hours')
);
create index vision_sets_user_time on public.vision_sets (user_id, started_at);

-- The photo a member gave so the cameras can find them again. Encrypted by the website; the database
-- cannot read it. For the website's server only: no policies, and no access for members or staff.
create table public.vision_faces (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  gym_id uuid not null references public.gyms (id) on delete cascade,
  photo text not null,
  created_at timestamptz not null default now(),
  -- The last visit it could have been needed for.
  last_used_at timestamptz not null default now()
);

alter table public.vision_policies enable row level security;
alter table public.vision_consents enable row level security;
alter table public.vision_devices enable row level security;
alter table public.vision_zones enable row level security;
alter table public.vision_sessions enable row level security;
alter table public.vision_sets enable row level security;
alter table public.vision_faces enable row level security;

-- The wording in force is public, on the website's privacy page: it is also the gym's published
-- statement of what is kept and for how long. Admins can read the earlier versions too.
create policy vision_policies_read on public.vision_policies for select to anon, authenticated
  using (active);
create policy vision_policies_admin_read on public.vision_policies for select to authenticated
  using (public.is_admin(gym_id));
-- An agreement is a record the gym has to be able to produce, so admins can see who agreed and when.
create policy vision_consents_read on public.vision_consents for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin(gym_id));
create policy vision_devices_admin_read on public.vision_devices for select to authenticated
  using (public.is_admin(gym_id));
create policy vision_zones_read on public.vision_zones for select to authenticated
  using (public.is_admin(gym_id) or (active and public.is_member(gym_id)));
create policy vision_zones_admin_write on public.vision_zones for all to authenticated
  using (public.is_admin(gym_id)) with check (public.is_admin(gym_id));
-- What the cameras noted about a member is theirs alone. Coaches and admins cannot read it.
create policy vision_sessions_own on public.vision_sessions for select to authenticated
  using (user_id = (select auth.uid()));
create policy vision_sets_own on public.vision_sets for select to authenticated
  using (user_id = (select auth.uid()));

grant select on public.vision_policies, public.vision_consents, public.vision_zones,
  public.vision_sessions, public.vision_sets to authenticated;
grant select on public.vision_policies to anon;
-- Never the fingerprint of a box's key.
grant select (id, gym_id, name, created_by, created_at, last_seen_at, revoked_at) on public.vision_devices to authenticated;
grant insert, update, delete on public.vision_zones to authenticated;
grant all on public.vision_policies, public.vision_consents, public.vision_devices, public.vision_zones,
  public.vision_sessions, public.vision_sets, public.vision_faces to service_role;

create trigger audit_vision_zones after insert or update or delete on public.vision_zones
  for each row execute function private.audit();
create trigger audit_vision_policies after insert on public.vision_policies
  for each row execute function private.audit();

-- Switching the cameras on or off, or changing how long their notes are kept, goes in the change log.
create function private.audit_vision_settings()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_log (gym_id, actor_id, action, entity, entity_id, details)
  values (new.id, (select auth.uid()), 'update', 'vision_settings', new.id::text, jsonb_build_object(
    'before', jsonb_build_object('enabled', old.vision_enabled, 'retention_days', old.vision_retention_days),
    'after', jsonb_build_object('enabled', new.vision_enabled, 'retention_days', new.vision_retention_days)));
  return null;
end $$;
create trigger audit_gym_vision after update on public.gyms for each row
  when (old.vision_enabled is distinct from new.vision_enabled or old.vision_retention_days is distinct from new.vision_retention_days)
  execute function private.audit_vision_settings();

-- ---------------------------------------------------------------------------------------------
-- Agreeing, and taking it back
-- ---------------------------------------------------------------------------------------------
create function public.publish_vision_policy(p_gym uuid, p_kind text, p_title text, p_body text)
returns public.vision_policies
language plpgsql security definer set search_path = '' as $$
declare
  v_policy public.vision_policies;
begin
  if not public.is_admin(p_gym) then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_kind is null or p_kind not in ('tracking', 'face') then raise exception 'invalid_kind'; end if;
  if length(btrim(coalesce(p_title, ''))) = 0 or length(btrim(coalesce(p_body, ''))) < 20 then
    raise exception 'policy_text_required';
  end if;
  -- Two admins publishing at once take turns, so versions stay in sequence.
  perform 1 from public.gyms g where g.id = p_gym for update;
  update public.vision_policies p set active = false where p.gym_id = p_gym and p.kind = p_kind and p.active;
  insert into public.vision_policies (gym_id, kind, title, body, version, created_by)
  values (p_gym, p_kind, btrim(p_title), btrim(p_body),
    (select coalesce(max(p.version), 0) + 1 from public.vision_policies p where p.gym_id = p_gym and p.kind = p_kind),
    auth.uid())
  returning * into v_policy;
  return v_policy;
end $$;

-- Whether the cameras may follow this member now: the gym has them switched on, the member is still
-- one, and they agreed to the wording in force. New wording means asking again.
create function private.vision_consent(p_user uuid, p_gym uuid, p_kind text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  -- A face photo is never used without the agreement to be followed.
  if p_kind = 'face' and not private.vision_consent(p_user, p_gym, 'tracking') then return false; end if;
  return exists (
    select 1 from public.vision_consents c
    join public.vision_policies p on p.id = c.policy_id and p.active
    join public.gyms g on g.id = c.gym_id and g.vision_enabled
    join public.gym_members m on m.gym_id = c.gym_id and m.user_id = c.user_id and m.status = 'active'
    where c.user_id = p_user and c.gym_id = p_gym and c.kind = p_kind and c.withdrawn_at is null);
end $$;

-- Removes what the cameras hold about a member. Their own log, where they saved any of it, stays.
create function private.forget_vision(p_user uuid, p_gym uuid, p_face_only boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.vision_faces where user_id = p_user and gym_id = p_gym;
  if p_face_only then return; end if;
  -- Sets go with their session.
  delete from public.vision_sessions where user_id = p_user and gym_id = p_gym;
end $$;

create function public.give_vision_consent(p_gym uuid, p_kind text, p_signed_name text, p_adult boolean)
returns public.vision_consents
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_policy public.vision_policies;
  v_born date;
  v_headers jsonb := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb;
  v_consent public.vision_consents;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if p_kind is null or p_kind not in ('tracking', 'face') then raise exception 'invalid_kind'; end if;
  if not exists (select 1 from public.gym_members m where m.gym_id = p_gym and m.user_id = v_uid and m.status = 'active') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not (select g.vision_enabled from public.gyms g where g.id = p_gym) then raise exception 'vision_off'; end if;
  select * into v_policy from public.vision_policies p where p.gym_id = p_gym and p.kind = p_kind and p.active;
  if not found then raise exception 'vision_off'; end if;
  if length(btrim(coalesce(p_signed_name, ''))) < 2 then raise exception 'signature_required'; end if;
  -- Adults only. A date of birth on file decides it; without one they have to say so themselves.
  select date_of_birth into v_born from public.profiles where id = v_uid;
  if p_adult is not true or (v_born is not null and v_born > public.gym_today(p_gym) - interval '18 years') then
    raise exception 'adults_only';
  end if;
  if p_kind = 'face' and not private.vision_consent(v_uid, p_gym, 'tracking') then raise exception 'tracking_consent_required'; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('vision:' || v_uid::text, 0));
  select * into v_consent from public.vision_consents c
    where c.gym_id = p_gym and c.user_id = v_uid and c.kind = p_kind and c.withdrawn_at is null;
  if found and v_consent.policy_id = v_policy.id then return v_consent; end if;
  -- An agreement to earlier wording is closed, not overwritten, so the record shows both.
  update public.vision_consents set withdrawn_at = now() where id = v_consent.id;
  insert into public.vision_consents (gym_id, user_id, kind, policy_id, signed_name, ip_address, user_agent)
  values (p_gym, v_uid, p_kind, v_policy.id, btrim(p_signed_name),
    split_part(v_headers ->> 'x-forwarded-for', ',', 1), v_headers ->> 'user-agent')
  returning * into v_consent;
  return v_consent;
end $$;

-- Taking back the agreement to be followed takes back the face photo with it.
create function public.withdraw_vision_consent(p_gym uuid, p_kind text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if p_kind is null or p_kind not in ('tracking', 'face') then raise exception 'invalid_kind'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('vision:' || v_uid::text, 0));
  update public.vision_consents set withdrawn_at = now()
    where gym_id = p_gym and user_id = v_uid and withdrawn_at is null and (kind = p_kind or p_kind = 'tracking');
  perform private.forget_vision(v_uid, p_gym, p_kind = 'face');
end $$;

-- For a member who asks at the desk, or who has left: an admin can do the same for them.
create function public.delete_vision_data(p_gym uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin(p_gym) then raise exception 'forbidden' using errcode = '42501'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('vision:' || p_user::text, 0));
  update public.vision_consents set withdrawn_at = now() where gym_id = p_gym and user_id = p_user and withdrawn_at is null;
  perform private.forget_vision(p_user, p_gym);
  insert into public.audit_log (gym_id, actor_id, action, entity, entity_id, details)
  values (p_gym, auth.uid(), 'delete', 'vision_data', p_user::text, jsonb_build_object('user_id', p_user));
end $$;

-- ---------------------------------------------------------------------------------------------
-- Sessions: how the box is told where to look, without being told who
-- ---------------------------------------------------------------------------------------------
create function private.open_vision_session(p_user uuid, p_gym uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not private.vision_consent(p_user, p_gym, 'tracking') then return false; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('vision:' || p_user::text, 0));
  -- A visit left open from earlier in the day is over.
  update public.vision_sessions set ended_at = now()
    where gym_id = p_gym and user_id = p_user and ended_at is null and opened_at < now() - interval '4 hours';
  -- Scanning again during a visit asks the box to find them at the desk again.
  update public.vision_sessions
    set link_kind = 'checkin', link_zone_id = null, link_requested_at = now(), bound_at = null, bound_by = null
    where gym_id = p_gym and user_id = p_user and ended_at is null;
  if not found then
    insert into public.vision_sessions (gym_id, user_id) values (p_gym, p_user);
  end if;
  update public.vision_faces set last_used_at = now() where user_id = p_user and gym_id = p_gym;
  return true;
end $$;

-- "I'm at Rack 3": for a member the cameras lost. Only during a visit that began with a scan at the
-- desk, so nobody can claim a place in the gym from somewhere else.
create function public.request_vision_link(p_zone uuid)
returns public.vision_sessions
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_zone public.vision_zones;
  v_session public.vision_sessions;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select * into v_zone from public.vision_zones where id = p_zone and active;
  if not found then raise exception 'zone_not_found'; end if;
  if not private.vision_consent(v_uid, v_zone.gym_id, 'tracking') then raise exception 'consent_required'; end if;
  update public.vision_sessions
    set link_kind = 'zone', link_zone_id = v_zone.id, link_requested_at = now(), bound_at = null, bound_by = null
    where gym_id = v_zone.gym_id and user_id = v_uid and ended_at is null and opened_at >= now() - interval '4 hours'
    returning * into v_session;
  if not found then raise exception 'no_open_session'; end if;
  return v_session;
end $$;

-- The member's own "stop following me for today".
create function public.end_vision_session()
returns void language sql security definer set search_path = '' as $$
  update public.vision_sessions set ended_at = now() where user_id = auth.uid() and ended_at is null;
$$;

-- Marks what the member put in their log, or did not want, so it is not offered again.
create function public.set_vision_sets_status(p_sets uuid[], p_status text)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_count int;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if p_status is null or p_status not in ('pending', 'used', 'dismissed') then raise exception 'invalid_status'; end if;
  update public.vision_sets set status = p_status where user_id = auth.uid() and id = any (coalesce(p_sets, '{}'));
  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- Everything the app's camera screen needs, in one answer.
create function public.my_vision(p_gym uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when auth.uid() is null or not public.is_member(p_gym) then null else jsonb_build_object(
    'enabled', g.vision_enabled and exists (select 1 from public.vision_policies p where p.gym_id = g.id and p.kind = 'tracking' and p.active),
    'retention_days', g.vision_retention_days,
    'policies', coalesce((select jsonb_object_agg(p.kind, jsonb_build_object('id', p.id, 'title', p.title, 'body', p.body, 'version', p.version))
      from public.vision_policies p where p.gym_id = g.id and p.active), '{}'::jsonb),
    'tracking', private.vision_consent(auth.uid(), g.id, 'tracking'),
    'face', private.vision_consent(auth.uid(), g.id, 'face'),
    'has_photo', exists (select 1 from public.vision_faces f where f.user_id = auth.uid() and f.gym_id = g.id),
    'session', (select jsonb_build_object('id', s.id, 'opened_at', s.opened_at, 'following', s.bound_at is not null)
      from public.vision_sessions s
      where s.gym_id = g.id and s.user_id = auth.uid() and s.ended_at is null and s.opened_at >= now() - interval '4 hours'),
    'zones', coalesce((select jsonb_agg(jsonb_build_object('id', z.id, 'name', z.name, 'kind', z.kind) order by z.position, z.name)
      from public.vision_zones z where z.gym_id = g.id and z.active and z.kind <> 'checkin'), '[]'::jsonb)
  ) end
  from public.gyms g where g.id = p_gym;
$$;

-- ---------------------------------------------------------------------------------------------
-- The boxes
-- ---------------------------------------------------------------------------------------------
create function private.vision_token_hash(p_token text)
returns text language sql immutable set search_path = '' as $$
  select encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex');
$$;

-- Returns the key once. It cannot be read again; a lost key means adding the box again.
create function public.create_vision_device(p_gym uuid, p_name text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_token text := 'hvb_' || encode(extensions.gen_random_bytes(32), 'hex');
  v_id uuid;
begin
  if not public.is_admin(p_gym) then raise exception 'forbidden' using errcode = '42501'; end if;
  insert into public.vision_devices (gym_id, name, token_hash, created_by)
  values (p_gym, btrim(p_name), private.vision_token_hash(v_token), auth.uid())
  returning id into v_id;
  insert into public.audit_log (gym_id, actor_id, action, entity, entity_id, details)
  values (p_gym, auth.uid(), 'insert', 'vision_devices', v_id::text, jsonb_build_object('name', btrim(p_name)));
  return jsonb_build_object('id', v_id, 'token', v_token);
end $$;

create function public.revoke_vision_device(p_device uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_device public.vision_devices;
begin
  select * into v_device from public.vision_devices where id = p_device;
  if not found or not public.is_admin(v_device.gym_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.vision_devices set revoked_at = coalesce(revoked_at, now()) where id = p_device;
  insert into public.audit_log (gym_id, actor_id, action, entity, entity_id, details)
  values (v_device.gym_id, auth.uid(), 'revoke', 'vision_devices', p_device::text, jsonb_build_object('name', v_device.name));
end $$;

-- Which gym a key belongs to, and a note that its box is alive. Null for a key that is wrong,
-- revoked, or for a gym that has the cameras switched off.
create function private.vision_device_gym(p_token text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_gym uuid;
begin
  update public.vision_devices d set last_seen_at = now()
    where d.token_hash = private.vision_token_hash(p_token) and d.revoked_at is null
    returning d.gym_id into v_gym;
  return v_gym;
end $$;

-- What a box may know: the places on the floor, what is being trained today, and the visits under
-- way as bare numbers. No names, no member ids.
create function public.vision_roster(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_gym public.gyms;
begin
  select g.* into v_gym from public.gyms g where g.id = private.vision_device_gym(p_token);
  if not found then return null; end if;
  if not v_gym.vision_enabled then
    return jsonb_build_object('enabled', false, 'server_time', now(), 'zones', '[]'::jsonb, 'exercises', '[]'::jsonb, 'sessions', '[]'::jsonb);
  end if;
  return jsonb_build_object(
    'enabled', true,
    'server_time', now(),
    'zones', coalesce((select jsonb_agg(jsonb_build_object(
        'id', z.id, 'slug', z.slug, 'kind', z.kind, 'exercise_id', z.exercise_id, 'load_kg', z.load_kg) order by z.position, z.slug)
      from public.vision_zones z where z.gym_id = v_gym.id and z.active), '[]'::jsonb),
    -- The whole library, with the movements in today's published workouts marked: in a class the
    -- answer is almost always one of those.
    'exercises', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'today', exists (
          select 1 from public.workout_items i join public.workouts w on w.id = i.workout_id
          where i.exercise_id = x.id and w.gym_id = v_gym.id and w.status = 'published' and w.publish_at <= now()
            and w.scheduled_date = public.gym_today(v_gym.id))) order by x.name)
      from public.exercises x where x.gym_id = v_gym.id and not x.archived), '[]'::jsonb),
    'sessions', coalesce((select jsonb_agg(jsonb_build_object(
        'id', s.id, 'following', s.bound_at is not null,
        'link', case when s.bound_at is null then jsonb_build_object(
          'kind', s.link_kind, 'zone', (select z.slug from public.vision_zones z where z.id = s.link_zone_id), 'requested_at', s.link_requested_at) end,
        'face', private.vision_consent(s.user_id, s.gym_id, 'face')
          and exists (select 1 from public.vision_faces f where f.user_id = s.user_id and f.gym_id = s.gym_id)) order by s.opened_at)
      from public.vision_sessions s
      where s.gym_id = v_gym.id and s.ended_at is null and s.opened_at >= now() - interval '4 hours'
        and private.vision_consent(s.user_id, s.gym_id, 'tracking')), '[]'::jsonb)
  );
end $$;

-- Takes what a box saw. Each event names a session; anything about a session that is not this gym's,
-- is over, or whose member has since said no is dropped without saying why.
create function public.ingest_vision_events(p_token text, p_events jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_gym uuid := private.vision_device_gym(p_token);
  v_event jsonb;
  v_session public.vision_sessions;
  v_zone public.vision_zones;
  v_exercise uuid;
  v_at timestamptz;
  v_start timestamptz;
  v_end timestamptz;
  v_accepted int := 0;
  v_ignored int := 0;
begin
  if v_gym is null then return null; end if;
  if jsonb_typeof(coalesce(p_events, 'null'::jsonb)) <> 'array' then raise exception 'invalid_events'; end if;
  if not (select g.vision_enabled from public.gyms g where g.id = v_gym) then
    return jsonb_build_object('accepted', 0, 'ignored', jsonb_array_length(p_events));
  end if;

  for v_event in select * from jsonb_array_elements(p_events)
  loop
    begin
      select * into v_session from public.vision_sessions s
        where s.id = (v_event ->> 'session')::uuid and s.gym_id = v_gym;
      if not found or not private.vision_consent(v_session.user_id, v_gym, 'tracking') then
        v_ignored := v_ignored + 1;
        continue;
      end if;

      if v_event ->> 'type' in ('bound', 'lost', 'ended') then
        v_at := (v_event ->> 'at')::timestamptz;
        -- Old news about a visit that has since been linked again, or is over, changes nothing.
        if v_session.ended_at is not null or v_at is null or v_at < v_session.link_requested_at - interval '5 seconds' or v_at > now() + interval '1 minute' then
          v_ignored := v_ignored + 1;
          continue;
        end if;
        if v_event ->> 'type' = 'bound' then
          update public.vision_sessions set bound_at = v_at,
            bound_by = case when v_event ->> 'by' in ('checkin', 'zone', 'face') then v_event ->> 'by' else link_kind end
            where id = v_session.id;
        elsif v_event ->> 'type' = 'lost' then
          update public.vision_sessions set bound_at = null, bound_by = null where id = v_session.id;
        else
          update public.vision_sessions set ended_at = v_at, bound_at = null, bound_by = null where id = v_session.id;
        end if;
        v_accepted := v_accepted + 1;

      elsif v_event ->> 'type' = 'set' then
        v_start := (v_event ->> 'started_at')::timestamptz;
        v_end := (v_event ->> 'ended_at')::timestamptz;
        -- Only what happened during the visit: not before the scan, and not after it ended.
        if v_start is null or v_end is null or v_start < v_session.opened_at - interval '1 minute'
          or v_end > least(coalesce(v_session.ended_at, now()), now()) + interval '2 minutes' then
          v_ignored := v_ignored + 1;
          continue;
        end if;
        select * into v_zone from public.vision_zones z where z.gym_id = v_gym and z.slug = v_event ->> 'zone';
        -- A place where only one thing is done says what it was, whatever the box guessed.
        v_exercise := coalesce(v_zone.exercise_id,
          (select x.id from public.exercises x where x.gym_id = v_gym and x.id = (v_event ->> 'exercise_id')::uuid));
        insert into public.vision_sets (
          gym_id, user_id, session_id, event_id, zone_id, exercise_id, exercise_key, started_at, ended_at,
          reps, load_kg, distance_m, exercise_confidence, reps_confidence, load_confidence
        ) values (
          v_gym, v_session.user_id, v_session.id, v_event ->> 'id', v_zone.id, v_exercise,
          coalesce(v_event ->> 'exercise', 'unknown'), v_start, v_end,
          (v_event ->> 'reps')::int,
          coalesce((v_event ->> 'load_kg')::numeric, v_zone.load_kg),
          (v_event ->> 'distance_m')::numeric,
          case when v_zone.exercise_id is not null then 1 else (v_event #>> '{confidence,exercise}')::numeric end,
          (v_event #>> '{confidence,reps}')::numeric,
          case when (v_event ->> 'load_kg') is null and v_zone.load_kg is not null then 1 else (v_event #>> '{confidence,load}')::numeric end
        ) on conflict (session_id, event_id) do nothing;
        -- A resend counts as accepted: the box can stop sending it.
        v_accepted := v_accepted + 1;
      else
        v_ignored := v_ignored + 1;
      end if;
    exception when others then
      -- One malformed event must not lose the rest of the batch.
      v_ignored := v_ignored + 1;
    end;
  end loop;
  return jsonb_build_object('accepted', v_accepted, 'ignored', v_ignored);
end $$;

-- Saving and reading the face photo, for the website's server.
create function public.save_vision_face(p_user uuid, p_gym uuid, p_photo text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.vision_consent(p_user, p_gym, 'face') then raise exception 'consent_required'; end if;
  if length(coalesce(p_photo, '')) not between 100 and 2000000 then raise exception 'invalid_photo'; end if;
  insert into public.vision_faces (user_id, gym_id, photo) values (p_user, p_gym, p_photo)
  on conflict (user_id) do update set gym_id = excluded.gym_id, photo = excluded.photo, created_at = now(), last_used_at = now();
end $$;

-- The photo for one visit under way, for the box that is looking for that member. Still encrypted;
-- the website needs to know whose it is to open it, and tells the box neither.
create function public.vision_face(p_token text, p_session uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_gym uuid := private.vision_device_gym(p_token);
begin
  if v_gym is null then return null; end if;
  return (select jsonb_build_object('photo', f.photo, 'user_id', f.user_id) from public.vision_sessions s
    join public.vision_faces f on f.user_id = s.user_id and f.gym_id = s.gym_id
    where s.id = p_session and s.gym_id = v_gym and s.ended_at is null and s.opened_at >= now() - interval '4 hours'
      and private.vision_consent(s.user_id, s.gym_id, 'face'));
end $$;

-- What the Cameras page shows: counts only.
create function public.vision_overview(p_gym uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin(p_gym) then raise exception 'forbidden' using errcode = '42501'; end if;
  return jsonb_build_object(
    'tracking', (select count(*) from public.gym_members m where m.gym_id = p_gym and private.vision_consent(m.user_id, p_gym, 'tracking')),
    'face', (select count(*) from public.gym_members m where m.gym_id = p_gym and private.vision_consent(m.user_id, p_gym, 'face')),
    'photos', (select count(*) from public.vision_faces f where f.gym_id = p_gym),
    'sessions_open', (select count(*) from public.vision_sessions s where s.gym_id = p_gym and s.ended_at is null and s.opened_at >= now() - interval '4 hours'),
    'sets_today', (select count(*) from public.vision_sets v where v.gym_id = p_gym and v.started_at >= now() - interval '24 hours'));
end $$;

-- ---------------------------------------------------------------------------------------------
-- Scanning in at the desk starts a visit for a member who agreed. As before otherwise, with one
-- more fact in the answer: whether the cameras are now looking for them.
-- ---------------------------------------------------------------------------------------------
create or replace function public.check_in_with_code(p_payload text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_parts text[] := string_to_array(btrim(coalesce(p_payload, '')), ':');
  v_user uuid;
  v_secret text;
  v_counter bigint := floor(extract(epoch from now()) / 30);
  v_gym uuid := public.default_gym_id();
  v_name text;
  v_booking public.bookings;
  v_session public.class_sessions;
  v_tracked boolean;
begin
  if not public.is_staff(v_gym) then raise exception 'forbidden' using errcode = '42501'; end if;
  if array_length(v_parts, 1) is distinct from 3 or v_parts[1] <> 'FC1' then
    return jsonb_build_object('result', 'invalid_code');
  end if;
  begin
    v_user := v_parts[2]::uuid;
  exception when others then
    return jsonb_build_object('result', 'invalid_code');
  end;

  select secret into v_secret from public.checkin_secrets where user_id = v_user;
  -- Accept the current 30-second window and its neighbours, to allow for clock drift.
  if v_secret is null or v_parts[3] not in (
    private.checkin_code(v_secret, v_counter - 2), private.checkin_code(v_secret, v_counter - 1),
    private.checkin_code(v_secret, v_counter), private.checkin_code(v_secret, v_counter + 1)
  ) then
    return jsonb_build_object('result', 'expired_code');
  end if;

  if not exists (select 1 from public.gym_members where gym_id = v_gym and user_id = v_user and status = 'active') then
    return jsonb_build_object('result', 'inactive_member');
  end if;

  select full_name into v_name from public.profiles where id = v_user;
  -- A valid code proves they are standing at the desk, booked into a class or not.
  v_tracked := private.open_vision_session(v_user, v_gym);

  select b.* into v_booking
    from public.bookings b
    join public.class_sessions s on s.id = b.session_id
    where b.user_id = v_user and b.gym_id = v_gym
      and b.status in ('booked', 'attended')
      and s.status = 'scheduled'
      and s.starts_at between now() - interval '30 minutes' and now() + interval '60 minutes'
    order by abs(extract(epoch from (s.starts_at - now())))
    limit 1;
  if not found then
    return jsonb_build_object('result', 'no_booking', 'athlete', v_name, 'user_id', v_user, 'tracked', v_tracked);
  end if;

  select * into v_session from public.class_sessions where id = v_booking.session_id for update;
  select * into v_booking from public.bookings where id = v_booking.id;
  if v_session.status <> 'scheduled' or v_booking.status not in ('booked', 'attended') then
    return jsonb_build_object('result', 'no_booking', 'athlete', v_name, 'user_id', v_user, 'tracked', v_tracked);
  end if;
  if v_booking.status = 'attended' then
    return jsonb_build_object('result', 'already_checked_in', 'athlete', v_name,
      'class', v_session.title, 'starts_at', v_session.starts_at, 'session_id', v_session.id, 'tracked', v_tracked);
  end if;

  perform public.check_in(v_booking.id, 'attended');
  return jsonb_build_object('result', 'checked_in', 'athlete', v_name,
    'class', v_session.title, 'starts_at', v_session.starts_at, 'session_id', v_session.id, 'tracked', v_tracked);
end $$;

-- ---------------------------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------------------------
revoke all on function
  private.audit_vision_settings(), private.vision_consent(uuid, uuid, text), private.forget_vision(uuid, uuid, boolean),
  private.open_vision_session(uuid, uuid), private.vision_token_hash(text), private.vision_device_gym(text)
  from public, anon, authenticated;

-- A new function can be run by anyone until that is taken away.
revoke all on function
  public.publish_vision_policy(uuid, text, text, text), public.give_vision_consent(uuid, text, text, boolean),
  public.withdraw_vision_consent(uuid, text), public.delete_vision_data(uuid, uuid), public.request_vision_link(uuid),
  public.end_vision_session(), public.set_vision_sets_status(uuid[], text), public.my_vision(uuid),
  public.create_vision_device(uuid, text), public.revoke_vision_device(uuid), public.vision_overview(uuid),
  public.vision_roster(text), public.ingest_vision_events(text, jsonb), public.vision_face(text, uuid),
  public.save_vision_face(uuid, uuid, text)
  from public, anon, authenticated;

grant execute on function
  public.publish_vision_policy(uuid, text, text, text), public.give_vision_consent(uuid, text, text, boolean),
  public.withdraw_vision_consent(uuid, text), public.delete_vision_data(uuid, uuid), public.request_vision_link(uuid),
  public.end_vision_session(), public.set_vision_sets_status(uuid[], text), public.my_vision(uuid),
  public.create_vision_device(uuid, text), public.revoke_vision_device(uuid), public.vision_overview(uuid)
  to authenticated, service_role;
-- What the boxes use goes through the website, which holds the only door.
grant execute on function
  public.vision_roster(text), public.ingest_vision_events(text, jsonb), public.vision_face(text, uuid),
  public.save_vision_face(uuid, uuid, text)
  to service_role;

-- ---------------------------------------------------------------------------------------------
-- Clearing out, every night
-- ---------------------------------------------------------------------------------------------
-- For the nightly job and the server only.
create function public.clean_vision()
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.vision_sessions set ended_at = opened_at + interval '4 hours', bound_at = null, bound_by = null
    where ended_at is null and opened_at < now() - interval '4 hours';
  -- Used or not: by now it is either in the member's own log or was not wanted.
  delete from public.vision_sets v using public.gyms g
    where g.id = v.gym_id and v.created_at < now() - make_interval(days => g.vision_retention_days);
  delete from public.vision_sessions s using public.gyms g
    where g.id = s.gym_id and s.ended_at < now() - make_interval(days => g.vision_retention_days)
      and not exists (select 1 from public.vision_sets v where v.session_id = s.id);
  -- A photo is only for finding someone who trains here. Once they have left, taken back their
  -- agreement, or not been followed for a year, it has no purpose. (Switching the cameras off for a
  -- while, or publishing new wording, stops a photo being used but does not delete it.)
  delete from public.vision_faces f
    where f.last_used_at < now() - interval '1 year'
      or not exists (select 1 from public.vision_consents c
        where c.user_id = f.user_id and c.gym_id = f.gym_id and c.kind = 'face' and c.withdrawn_at is null)
      or not exists (select 1 from public.gym_members m
        where m.user_id = f.user_id and m.gym_id = f.gym_id and m.status = 'active');
end $$;
revoke all on function public.clean_vision() from public, anon, authenticated;
grant execute on function public.clean_vision() to service_role;

select cron.schedule('clean-vision', '41 9 * * *', 'select public.clean_vision()');
