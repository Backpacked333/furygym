-- Community: members who choose to take part share finished workouts, give high-fives, comment and
-- appear on leaderboards.
--
-- Nobody is in it until they join, and leaving erases everything they posted. Athletes never read
-- these tables, each other's profiles or each other's logs: the functions below return only what a
-- member chose to share, under a short name ("Alex R."). Reporting, blocking and a word filter are
-- there because the App Store asks for them wherever members write to each other.

create table public.community_members (
  gym_id uuid not null references public.gyms (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  on_leaderboards boolean not null default true,
  -- Separate, because visitors can read the gym's screens.
  on_tv boolean not null default false,
  joined_at timestamptz not null default now(),
  primary key (gym_id, user_id)
);
create index community_members_user on public.community_members (user_id);

-- Kept apart from membership so that leaving and joining again does not lift it.
create table public.community_mutes (
  gym_id uuid not null references public.gyms (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  muted_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (gym_id, user_id)
);

create table public.community_posts (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null,
  user_id uuid not null,
  -- The post shows the log as it is now, so correcting a result corrects the post.
  log_id uuid not null unique references public.workout_logs (id) on delete cascade,
  caption text check (length(caption) between 1 and 500),
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  removed_by uuid references public.profiles (id) on delete set null,
  foreign key (gym_id, user_id) references public.community_members (gym_id, user_id) on delete cascade
);
create index community_posts_feed on public.community_posts (gym_id, created_at desc) where removed_at is null;
create index community_posts_author on public.community_posts (gym_id, user_id);

create table public.community_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.community_posts (id) on delete cascade,
  gym_id uuid not null,
  user_id uuid not null,
  body text not null check (length(btrim(body)) between 1 and 500),
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  removed_by uuid references public.profiles (id) on delete set null,
  foreign key (gym_id, user_id) references public.community_members (gym_id, user_id) on delete cascade
);
create index community_comments_post on public.community_comments (post_id, created_at);
create index community_comments_author on public.community_comments (gym_id, user_id, created_at desc);

create table public.community_high_fives (
  post_id uuid not null references public.community_posts (id) on delete cascade,
  gym_id uuid not null,
  user_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id),
  foreign key (gym_id, user_id) references public.community_members (gym_id, user_id) on delete cascade
);
create index community_high_fives_author on public.community_high_fives (gym_id, user_id);

create table public.community_blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index community_blocks_blocked on public.community_blocks (blocked_id);

create table public.community_reports (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  -- Cleared when the author deletes it. The words they used stay below for staff to judge.
  post_id uuid references public.community_posts (id) on delete set null,
  comment_id uuid references public.community_comments (id) on delete set null,
  quoted text,
  reason text not null check (reason in ('abuse', 'sexual', 'spam', 'privacy', 'other')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.profiles (id) on delete set null,
  check (post_id is null or comment_id is null),
  unique (reporter_id, post_id),
  unique (reporter_id, comment_id)
);
create index community_reports_open on public.community_reports (gym_id, created_at) where resolved_at is null;
create index community_reports_post on public.community_reports (post_id);
create index community_reports_comment on public.community_reports (comment_id);

-- Words the gym does not want, on top of the built-in list.
create table public.community_words (
  gym_id uuid not null references public.gyms (id) on delete cascade,
  word text not null check (word = lower(word) and length(word) between 2 and 40 and word ~ '^[[:alnum:]]([[:alnum:] ''-]*[[:alnum:]])?$'),
  created_at timestamptz not null default now(),
  primary key (gym_id, word)
);

-- Whether the gym's screens show today's results, for members who agreed to be on them.
alter table public.display_state add column show_results boolean not null default false;

alter table public.community_members enable row level security;
alter table public.community_mutes enable row level security;
alter table public.community_posts enable row level security;
alter table public.community_comments enable row level security;
alter table public.community_high_fives enable row level security;
alter table public.community_blocks enable row level security;
alter table public.community_reports enable row level security;
alter table public.community_words enable row level security;

-- Staff read what they moderate. Who blocked whom is nobody's business but the member's own.
create policy community_members_staff_read on public.community_members for select to authenticated using (public.is_staff(gym_id));
create policy community_mutes_staff_read on public.community_mutes for select to authenticated using (public.is_staff(gym_id));
create policy community_posts_staff_read on public.community_posts for select to authenticated using (public.is_staff(gym_id));
create policy community_comments_staff_read on public.community_comments for select to authenticated using (public.is_staff(gym_id));
create policy community_reports_staff_read on public.community_reports for select to authenticated using (public.is_staff(gym_id));
create policy community_words_staff on public.community_words for all to authenticated
  using (public.is_staff(gym_id)) with check (public.is_staff(gym_id));

revoke all on public.community_members, public.community_mutes, public.community_posts, public.community_comments,
  public.community_high_fives, public.community_blocks, public.community_reports, public.community_words from anon, authenticated;
grant select on public.community_members, public.community_mutes, public.community_posts, public.community_comments,
  public.community_reports to authenticated;
grant select, insert, delete on public.community_words to authenticated;
grant all on public.community_members, public.community_mutes, public.community_posts, public.community_comments,
  public.community_high_fives, public.community_blocks, public.community_reports, public.community_words to service_role;

-- ---------------------------------------------------------------------------------------------
-- Rules shared by the functions below
-- ---------------------------------------------------------------------------------------------
create function private.short_name(p_name text)
returns text language sql immutable set search_path = '' as $$
  select case when btrim(coalesce(p_name, '')) = '' then 'Athlete'
    else split_part(btrim(p_name), ' ', 1)
      || case when position(' ' in btrim(p_name)) > 0 then ' ' || upper(left(split_part(btrim(p_name), ' ', -1), 1)) || '.' else '' end end;
$$;

create function private.community_staff(p_user uuid, p_gym uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.gym_members gm
    where gm.gym_id = p_gym and gm.user_id = p_user and gm.status = 'active' and gm.role <> 'athlete');
$$;

-- Creating an account is free, so an account alone does not open the community: a membership, a
-- program under way or a place on the staff does.
create function private.community_access(p_user uuid, p_gym uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.community_staff(p_user, p_gym)
    or private.has_facility_access(p_user, p_gym)
    or exists (
      select 1 from public.enrollments e join public.gym_members gm on gm.gym_id = e.gym_id and gm.user_id = e.user_id
      where e.user_id = p_user and e.gym_id = p_gym and e.status = 'active' and gm.status = 'active'
        and public.gym_today(p_gym) <= e.expires_at);
$$;

-- The signed-in member, or an error the app can explain.
create function private.community_viewer(p_gym uuid, p_writes boolean default false)
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if p_gym is null or not private.community_access(v_uid, p_gym) then raise exception 'community_unavailable'; end if;
  if not exists (select 1 from public.community_members m where m.gym_id = p_gym and m.user_id = v_uid) then
    raise exception 'community_join_first';
  end if;
  if p_writes and exists (select 1 from public.community_mutes m where m.gym_id = p_gym and m.user_id = v_uid) then
    raise exception 'community_muted';
  end if;
  return v_uid;
end $$;

-- Neither sees the other once one of them has blocked, and people who left the gym drop out.
create function private.community_sees(p_viewer uuid, p_author uuid, p_gym uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.gym_members gm where gm.gym_id = p_gym and gm.user_id = p_author and gm.status = 'active')
    and not exists (select 1 from public.community_blocks b
      where (b.blocker_id = p_viewer and b.blocked_id = p_author) or (b.blocker_id = p_author and b.blocked_id = p_viewer));
$$;

-- What a member reported disappears for them at once, and for everyone after three open reports,
-- until staff have looked.
create function private.community_post_visible(p_post public.community_posts, p_viewer uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_post.removed_at is null
    and private.community_sees(p_viewer, p_post.user_id, p_post.gym_id)
    and not exists (select 1 from public.community_reports r where r.post_id = p_post.id and r.reporter_id = p_viewer)
    and (p_post.user_id = p_viewer
      or (select count(*) from public.community_reports r where r.post_id = p_post.id and r.resolved_at is null) < 3);
$$;

create function private.community_comment_visible(p_comment public.community_comments, p_viewer uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_comment.removed_at is null
    and private.community_sees(p_viewer, p_comment.user_id, p_comment.gym_id)
    and not exists (select 1 from public.community_reports r where r.comment_id = p_comment.id and r.reporter_id = p_viewer)
    and (p_comment.user_id = p_viewer
      or (select count(*) from public.community_reports r where r.comment_id = p_comment.id and r.resolved_at is null) < 3);
$$;

-- Slurs and the strongest language, whole words only; staff add their own. Links are refused because
-- they are nearly always spam here.
create function private.community_text(p_gym uuid, p_text text)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  v_text text := nullif(btrim(coalesce(p_text, '')), '');
begin
  if v_text is null then return null; end if;
  if length(v_text) > 500 then raise exception 'community_too_long'; end if;
  if v_text ~* '(https?://|www\.)' then raise exception 'community_links'; end if;
  if lower(v_text) ~ '\m(fuck\w*|motherfuck\w*|cunts?|bitch(es)?|whores?|sluts?|fag(got)?s?|nigg(er|a)s?|retards?|spics?|kikes?|chinks?|trann(y|ies))\M'
    or exists (select 1 from public.community_words w where w.gym_id = p_gym and lower(v_text) ~ ('\m' || w.word || '\M')) then
    raise exception 'community_language';
  end if;
  return v_text;
end $$;

-- ---------------------------------------------------------------------------------------------
-- Joining and leaving
-- ---------------------------------------------------------------------------------------------
create function public.community_me(p_gym uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'available', private.community_access(p.id, p_gym),
    'joined', m.user_id is not null,
    'name', private.short_name(p.full_name),
    'on_leaderboards', coalesce(m.on_leaderboards, true),
    'on_tv', coalesce(m.on_tv, false),
    'muted', exists (select 1 from public.community_mutes x where x.gym_id = p_gym and x.user_id = p.id),
    'blocked', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'name', private.short_name(o.full_name)) order by b.created_at)
      from public.community_blocks b join public.profiles o on o.id = b.blocked_id where b.blocker_id = p.id), '[]'::jsonb))
  from public.profiles p
  left join public.community_members m on m.gym_id = p_gym and m.user_id = p.id
  where p.id = auth.uid();
$$;

-- Joins, or changes the two choices of someone who has.
create function public.join_community(p_gym uuid, p_on_leaderboards boolean default true, p_on_tv boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if not private.community_access(v_uid, p_gym) then raise exception 'community_unavailable'; end if;
  insert into public.community_members (gym_id, user_id, on_leaderboards, on_tv)
    values (p_gym, v_uid, coalesce(p_on_leaderboards, true), coalesce(p_on_tv, false))
    on conflict (gym_id, user_id) do update set on_leaderboards = excluded.on_leaderboards, on_tv = excluded.on_tv;
end $$;

-- Takes the member's posts, comments and high-fives with it.
create function public.leave_community(p_gym uuid)
returns void language sql security definer set search_path = '' as $$
  delete from public.community_members where gym_id = p_gym and user_id = auth.uid();
$$;

-- ---------------------------------------------------------------------------------------------
-- The feed
-- ---------------------------------------------------------------------------------------------
create function private.community_post_json(p_post public.community_posts, p_viewer uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', p_post.id, 'user_id', p_post.user_id, 'name', private.short_name(p.full_name),
    'is_staff', private.community_staff(p_post.user_id, p_post.gym_id),
    'is_mine', p_post.user_id = p_viewer,
    'created_at', p_post.created_at, 'caption', p_post.caption,
    'workout_title', w.title, 'track', t.name, 'track_color', t.color,
    'performed_on', l.performed_on, 'tier', l.tier, 'duration_seconds', l.duration_seconds,
    -- The best record of each lift or benchmark, not one line a set.
    'prs', coalesce((
      select jsonb_agg(jsonb_build_object('title', r.title, 'load_kg', r.load_kg, 'reps', r.reps, 'time_seconds', r.time_seconds) order by r.title)
      from (
        select distinct on (coalesce(e.benchmark_name, x.name, i.title))
          coalesce(e.benchmark_name, x.name, i.title) as title, e.load_kg, e.reps, e.time_seconds
        from public.workout_log_entries e
        left join public.exercises x on x.id = e.exercise_id
        left join public.workout_items i on i.id = e.workout_item_id
        where e.log_id = l.id and e.is_pr and coalesce(e.benchmark_name, x.name, i.title) is not null
        order by coalesce(e.benchmark_name, x.name, i.title), e.load_kg desc nulls last, e.reps desc nulls last) r), '[]'::jsonb),
    -- The visit count, when this was the day it reached one the gym celebrates.
    'milestone', (
      select (v.total / g.milestone_visits) * g.milestone_visits
      from (
        select count(*)::int as total, count(*) filter (where (s.starts_at at time zone g.timezone)::date = l.performed_on)::int as that_day
        from public.bookings b join public.class_sessions s on s.id = b.session_id
        where b.user_id = p_post.user_id and b.gym_id = p_post.gym_id and b.status = 'attended'
          and (s.starts_at at time zone g.timezone)::date <= l.performed_on) v
      where v.total / g.milestone_visits > (v.total - v.that_day) / g.milestone_visits),
    'high_fives', (select count(*) from public.community_high_fives h
      where h.post_id = p_post.id and private.community_sees(p_viewer, h.user_id, h.gym_id)),
    'high_fived', exists (select 1 from public.community_high_fives h where h.post_id = p_post.id and h.user_id = p_viewer),
    'comments', (select count(*) from public.community_comments c where c.post_id = p_post.id and private.community_comment_visible(c, p_viewer)))
  from public.workout_logs l
  join public.workouts w on w.id = l.workout_id
  join public.profiles p on p.id = p_post.user_id
  join public.gyms g on g.id = p_post.gym_id
  left join public.tracks t on t.id = w.track_id
  where l.id = p_post.log_id;
$$;

-- Newest first. The next page starts before the last post's created_at.
create function public.community_feed(p_gym uuid, p_before timestamptz default null, p_limit int default 20)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := private.community_viewer(p_gym);
begin
  return coalesce((
    select jsonb_agg(private.community_post_json(page, v_uid) order by page.created_at desc)
    from (
      select c.* from public.community_posts c
      where c.gym_id = p_gym and c.removed_at is null and (p_before is null or c.created_at < p_before)
        and private.community_post_visible(c, v_uid)
      order by c.created_at desc limit least(greatest(coalesce(p_limit, 20), 1), 50)) page), '[]'::jsonb);
end $$;

-- A post the viewer may see, or an error.
create function private.community_post_for(p_post uuid, p_writes boolean default false)
returns public.community_posts language plpgsql stable security definer set search_path = '' as $$
declare
  v_post public.community_posts;
begin
  select * into v_post from public.community_posts where id = p_post;
  if not found then raise exception 'community_gone'; end if;
  if not private.community_post_visible(v_post, private.community_viewer(v_post.gym_id, p_writes)) then raise exception 'community_gone'; end if;
  return v_post;
end $$;

-- One post with its comments, oldest first.
create function public.community_post(p_post uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_post public.community_posts := private.community_post_for(p_post);
  v_uid uuid := auth.uid();
begin
  return jsonb_build_object('post', private.community_post_json(v_post, v_uid), 'comments', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.id, 'user_id', c.user_id, 'name', private.short_name(p.full_name),
      'is_staff', private.community_staff(c.user_id, c.gym_id), 'is_mine', c.user_id = v_uid,
      'can_delete', v_uid in (c.user_id, v_post.user_id),
      'created_at', c.created_at, 'body', c.body) order by c.created_at)
    from public.community_comments c join public.profiles p on p.id = c.user_id
    where c.post_id = p_post and private.community_comment_visible(c, v_uid)), '[]'::jsonb));
end $$;

-- Shares one of the member's own logs, or changes what they wrote about it.
create function public.share_workout(p_log uuid, p_caption text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_log public.workout_logs;
  v_id uuid;
begin
  select * into v_log from public.workout_logs where id = p_log and user_id = auth.uid();
  if not found then raise exception 'log_not_found'; end if;
  perform private.community_viewer(v_log.gym_id, true);
  insert into public.community_posts (gym_id, user_id, log_id, caption)
    values (v_log.gym_id, v_log.user_id, v_log.id, private.community_text(v_log.gym_id, p_caption))
    on conflict (log_id) do update set caption = excluded.caption where community_posts.removed_at is null
    returning id into v_id;
  -- Taken down by staff: sharing it again would put it back.
  if v_id is null then raise exception 'community_removed'; end if;
  return v_id;
end $$;

-- Whether a log is shared, for its page in the app.
create function public.shared_post(p_log uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select id from public.community_posts where log_id = p_log and user_id = auth.uid() and removed_at is null;
$$;

create function public.delete_community_post(p_post uuid)
returns void language sql security definer set search_path = '' as $$
  delete from public.community_posts where id = p_post and user_id = auth.uid() and removed_at is null;
$$;

create function public.high_five(p_post uuid, p_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_post public.community_posts := private.community_post_for(p_post, true);
begin
  if p_on then
    insert into public.community_high_fives (post_id, gym_id, user_id) values (p_post, v_post.gym_id, auth.uid()) on conflict do nothing;
  else
    delete from public.community_high_fives where post_id = p_post and user_id = auth.uid();
  end if;
end $$;

create function public.add_community_comment(p_post uuid, p_body text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_post public.community_posts := private.community_post_for(p_post, true);
  v_body text := private.community_text(v_post.gym_id, p_body);
  v_id uuid;
begin
  if v_body is null then raise exception 'community_empty'; end if;
  if (select count(*) from public.community_comments c
      where c.gym_id = v_post.gym_id and c.user_id = auth.uid() and c.created_at > now() - interval '10 minutes') >= 20 then
    raise exception 'community_slow_down';
  end if;
  insert into public.community_comments (post_id, gym_id, user_id, body) values (p_post, v_post.gym_id, auth.uid(), v_body) returning id into v_id;
  return v_id;
end $$;

-- By whoever wrote it, or whoever's post it is on.
create function public.delete_community_comment(p_comment uuid)
returns void language sql security definer set search_path = '' as $$
  delete from public.community_comments c where c.id = p_comment and c.removed_at is null
    and (c.user_id = auth.uid() or exists (select 1 from public.community_posts p where p.id = c.post_id and p.user_id = auth.uid()));
$$;

-- ---------------------------------------------------------------------------------------------
-- Reporting and blocking
-- ---------------------------------------------------------------------------------------------
create function public.report_community(p_reason text, p_post uuid default null, p_comment uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_comment public.community_comments;
  v_post public.community_posts;
begin
  if (p_post is null) = (p_comment is null) then raise exception 'community_gone'; end if;
  if p_comment is not null then
    select * into v_comment from public.community_comments where id = p_comment;
    if not found then raise exception 'community_gone'; end if;
  end if;
  v_post := private.community_post_for(coalesce(p_post, v_comment.post_id));
  if auth.uid() = coalesce(v_comment.user_id, v_post.user_id) then raise exception 'community_own'; end if;
  insert into public.community_reports (gym_id, reporter_id, author_id, post_id, comment_id, quoted, reason)
    values (v_post.gym_id, auth.uid(), coalesce(v_comment.user_id, v_post.user_id), p_post, p_comment, coalesce(v_comment.body, v_post.caption), p_reason)
    on conflict do nothing;
end $$;

create function public.block_member(p_user uuid, p_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if not p_on then
    delete from public.community_blocks where blocker_id = v_uid and blocked_id = p_user;
  elsif p_user = v_uid then
    raise exception 'community_own';
  -- Only someone they could have met here, so this cannot be used to look up accounts.
  elsif exists (select 1 from public.community_members a join public.community_members b on b.gym_id = a.gym_id
      where a.user_id = v_uid and b.user_id = p_user) then
    insert into public.community_blocks (blocker_id, blocked_id) values (v_uid, p_user) on conflict do nothing;
  end if;
end $$;

-- ---------------------------------------------------------------------------------------------
-- Staff
-- ---------------------------------------------------------------------------------------------
-- Takes something down, or keeps it (which also puts it back). Either way its reports are answered.
create function public.moderate_community(p_remove boolean, p_post uuid default null, p_comment uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_gym uuid;
  v_author uuid;
begin
  if p_post is not null then
    select gym_id, user_id into v_gym, v_author from public.community_posts where id = p_post;
  else
    select gym_id, user_id into v_gym, v_author from public.community_comments where id = p_comment;
  end if;
  if v_gym is null or not public.is_staff(v_gym) then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_post is not null then
    update public.community_posts set removed_at = case when p_remove then now() end, removed_by = case when p_remove then auth.uid() end where id = p_post;
    update public.community_reports set resolved_at = now(), resolved_by = auth.uid() where post_id = p_post and resolved_at is null;
  else
    update public.community_comments set removed_at = case when p_remove then now() end, removed_by = case when p_remove then auth.uid() end where id = p_comment;
    update public.community_reports set resolved_at = now(), resolved_by = auth.uid() where comment_id = p_comment and resolved_at is null;
  end if;
  insert into public.audit_log (gym_id, actor_id, action, entity, entity_id, details)
    values (v_gym, auth.uid(), case when p_remove then 'remove' else 'keep' end, case when p_post is not null then 'community_posts' else 'community_comments' end, coalesce(p_post, p_comment)::text,
      jsonb_build_object('user_id', v_author));
end $$;

-- For a report whose post or comment its author has since deleted.
create function public.close_community_report(p_report uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.community_reports r set resolved_at = now(), resolved_by = auth.uid()
    where r.id = p_report and r.resolved_at is null and public.is_staff(r.gym_id);
  if not found then raise exception 'forbidden' using errcode = '42501'; end if;
end $$;

-- A muted member can still read. They cannot post, comment or give high-fives.
create function public.mute_community_member(p_gym uuid, p_user uuid, p_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_staff(p_gym) or not exists (select 1 from public.gym_members gm where gm.gym_id = p_gym and gm.user_id = p_user) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_on then
    insert into public.community_mutes (gym_id, user_id, muted_by) values (p_gym, p_user, auth.uid()) on conflict do nothing;
  else
    delete from public.community_mutes where gym_id = p_gym and user_id = p_user;
  end if;
  insert into public.audit_log (gym_id, actor_id, action, entity, entity_id, details)
    values (p_gym, auth.uid(), case when p_on then 'mute' else 'unmute' end, 'community_members', p_user::text,
      jsonb_build_object('user_id', p_user));
end $$;

-- ---------------------------------------------------------------------------------------------
-- Leaderboards
-- ---------------------------------------------------------------------------------------------
-- Each block is ranked on what its coach asked athletes to record: an AMRAP by total reps, otherwise
-- the fastest time, else the heaviest load, the longest distance or the most reps. Blocks with none
-- of those (a warm-up) are not ranked.
create function private.workout_results(p_workout uuid)
returns table (item_id uuid, title text, item_position int, score text, tier text, user_id uuid, value numeric)
language sql stable security definer set search_path = '' as $$
  with items as (
    select i.id, i.title, i.position, w.gym_id, case
        when i.timer_kind = 'amrap' and 'reps' = any (i.metrics) then 'reps'
        when 'time' = any (i.metrics) then 'time'
        when 'load' = any (i.metrics) then 'load'
        when 'distance' = any (i.metrics) then 'distance'
        when 'reps' = any (i.metrics) then 'reps' end as score
    from public.workout_items i join public.workouts w on w.id = i.workout_id
    where i.workout_id = p_workout),
  scored as (
    select i.id, i.title, i.position, i.score, l.tier, l.user_id, case i.score
        when 'time' then min(e.time_seconds)
        when 'load' then max(e.load_kg)
        when 'distance' then max(e.distance_m)
        else sum(e.reps * greatest(coalesce(e.sets, 1), 1)) end::numeric as value
    from items i
    join public.workout_log_entries e on e.workout_item_id = i.id
    join public.workout_logs l on l.id = e.log_id
    join public.community_members m on m.gym_id = i.gym_id and m.user_id = l.user_id and m.on_leaderboards
    join public.gym_members gm on gm.gym_id = i.gym_id and gm.user_id = l.user_id and gm.status = 'active'
    where i.score is not null
    group by i.id, i.title, i.position, i.score, l.id)
  -- Someone doing an online program a second time counts once, with their better result.
  select distinct on (s.id, s.tier is not distinct from 'scaled', s.user_id) s.id, s.title, s.position, s.score, s.tier, s.user_id, s.value
  from scored s where s.value > 0
  order by s.id, s.tier is not distinct from 'scaled', s.user_id, case when s.score = 'time' then s.value else -s.value end;
$$;

-- Scaled results are ranked apart from the rest. A result with neither choice is from a workout that
-- offered none, so it is ranked with Rx.
create function public.workout_leaderboard(p_workout uuid)
returns table (item_id uuid, title text, score text, tier text, rank bigint, user_id uuid, name text, is_me boolean, value numeric)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_gym uuid := (select w.gym_id from public.workouts w where w.id = p_workout);
  v_uid uuid := private.community_viewer(v_gym);
begin
  if not (public.can_view_workout(p_workout) or public.is_staff(v_gym)) then raise exception 'workout_locked'; end if;
  return query
    select r.item_id, r.title, r.score, r.tier,
      rank() over (partition by r.item_id, r.tier is not distinct from 'scaled' order by case when r.score = 'time' then r.value else -r.value end),
      r.user_id, private.short_name(p.full_name), r.user_id = v_uid, r.value
    from private.workout_results(p_workout) r join public.profiles p on p.id = r.user_id
    where private.community_sees(v_uid, r.user_id, v_gym)
    order by r.item_position, r.item_id, r.tier is not distinct from 'scaled', 5, 7;
end $$;

-- The top five for a screen on the wall, from the last ranked block, which is where the day's race is.
-- Scaled only when there is nothing else. Only members who agreed to be on screens.
create function private.display_results(p_workout uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with agreed as (
    select r.*, private.short_name(p.full_name) as name
    from private.workout_results(p_workout) r
    join public.workouts w on w.id = p_workout
    join public.community_members m on m.gym_id = w.gym_id and m.user_id = r.user_id and m.on_tv
    join public.profiles p on p.id = r.user_id),
  board as (
    select item_id, tier is not distinct from 'scaled' as scaled from agreed order by item_position desc, item_id, 2 limit 1),
  top as (
    select a.*, rank() over (order by case when a.score = 'time' then a.value else -a.value end) as place
    from agreed a join board b on b.item_id = a.item_id and b.scaled = (a.tier is not distinct from 'scaled')
    order by place, a.name limit 5)
  select jsonb_build_object('title', min(title), 'score', min(score), 'tier', min(tier),
    'rows', jsonb_agg(jsonb_build_object('rank', place, 'name', name, 'value', value) order by place, name))
  from top having count(*) > 0;
$$;

-- As before, plus today's results.
create or replace function public.get_display(p_token text)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_gym public.gyms;
  v_state public.display_state;
  v_today date;
  v_workouts jsonb;
  v_class jsonb;
begin
  select g.* into v_gym
    from public.gym_secrets s join public.gyms g on g.id = s.gym_id
    where s.display_token = p_token;
  if not found then return null; end if;

  select * into v_state from public.display_state where gym_id = v_gym.id;
  v_today := public.gym_today(v_gym.id);

  select coalesce(jsonb_agg(wk.doc order by wk.position, wk.title), '[]'::jsonb) into v_workouts
  from (
    select
      coalesce(t.position, 0) as position,
      w.title,
      jsonb_build_object(
        'id', w.id,
        'title', w.title,
        'description', w.description,
        'coach_notes', case when v_state.show_coach_notes then w.coach_notes end,
        'track', t.name,
        'track_color', t.color,
        'items', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', i.id, 'section', i.section, 'title', i.title,
            'prescription', i.prescription, 'scaling', i.scaling, 'notes', i.notes
          ) order by i.position, i.created_at)
          from public.workout_items i where i.workout_id = w.id), '[]'::jsonb),
        'results', case when v_state.show_results then private.display_results(w.id) end
      ) as doc
    from public.workouts w
    left join public.tracks t on t.id = w.track_id
    where w.gym_id = v_gym.id
      and w.status = 'published'
      and w.publish_at <= now()
      and (
        (v_state.mode = 'manual' and w.id = v_state.workout_id)
        or (v_state.mode = 'auto'
            and w.scheduled_date = v_today
            and not w.is_template
            and (v_state.track_id is null or w.track_id = v_state.track_id))
      )
  ) wk;

  -- The class on the floor stays up until it ends. From fifteen minutes before the next class starts
  -- that one takes over, so arriving athletes see their own countdown and check-ins, and it keeps
  -- the card once it starts even if the earlier class is still running. Otherwise the next class
  -- starting within three hours.
  select jsonb_build_object(
      'id', s.id,
      'title', s.title,
      'starts_at', s.starts_at,
      'ends_at', s.ends_at,
      'track', t.name,
      'track_color', t.color,
      'coach', c.full_name,
      'capacity', s.capacity,
      'booked', (select count(*) from public.bookings b where b.session_id = s.id and b.status in ('booked', 'attended')),
      'checked_in', (select count(*) from public.bookings b where b.session_id = s.id and b.status = 'attended'),
      'checked_in_names', case when v_state.show_checked_in then coalesce((
          select jsonb_agg(
            split_part(p.full_name, ' ', 1)
              || case when position(' ' in btrim(p.full_name)) > 0
                      then ' ' || left(split_part(btrim(p.full_name), ' ', -1), 1) || '.' else '' end
            order by b.checked_in_at)
          from public.bookings b join public.profiles p on p.id = b.user_id
          where b.session_id = s.id and b.status = 'attended'), '[]'::jsonb)
        else '[]'::jsonb end
    ) into v_class
  from public.class_sessions s
  left join public.tracks t on t.id = s.track_id
  left join public.profiles c on c.id = s.coach_id
  where s.gym_id = v_gym.id and s.status = 'scheduled'
    and s.ends_at > now()
    and s.starts_at <= now() + interval '3 hours'
    and (v_state.track_id is null or s.track_id = v_state.track_id)
  order by
    -- of the classes on the floor or about to start, the one that started last; else the soonest
    (s.starts_at <= now() + interval '15 minutes') desc,
    case when s.starts_at <= now() + interval '15 minutes' then s.starts_at end desc,
    s.starts_at, s.title, s.id
  limit 1;

  return jsonb_build_object(
    'gym', v_gym.name,
    'date', v_today,
    'timezone', v_gym.timezone,
    'mode', v_state.mode,
    'message', v_state.message,
    'workouts', case when v_state.mode = 'off' then '[]'::jsonb else v_workouts end,
    'next_class', case when v_state.mode = 'off' then null else v_class end,
    'updated_at', v_state.updated_at,
    -- Screens count down against this, not their own clock, which is often wrong on TV hardware.
    'server_time', now()
  );
end $$;


revoke all on function
  private.short_name(text), private.community_staff(uuid, uuid), private.community_access(uuid, uuid),
  private.community_viewer(uuid, boolean), private.community_sees(uuid, uuid, uuid),
  private.community_post_visible(public.community_posts, uuid), private.community_comment_visible(public.community_comments, uuid),
  private.community_text(uuid, text), private.community_post_json(public.community_posts, uuid),
  private.community_post_for(uuid, boolean), private.workout_results(uuid), private.display_results(uuid)
  from public, anon, authenticated;

revoke all on function
  public.community_me(uuid), public.join_community(uuid, boolean, boolean), public.leave_community(uuid),
  public.community_feed(uuid, timestamptz, int), public.community_post(uuid), public.share_workout(uuid, text),
  public.shared_post(uuid), public.delete_community_post(uuid), public.high_five(uuid, boolean),
  public.add_community_comment(uuid, text), public.delete_community_comment(uuid),
  public.report_community(text, uuid, uuid), public.block_member(uuid, boolean),
  public.moderate_community(boolean, uuid, uuid), public.close_community_report(uuid),
  public.mute_community_member(uuid, uuid, boolean), public.workout_leaderboard(uuid)
  from public, anon;
grant execute on function
  public.community_me(uuid), public.join_community(uuid, boolean, boolean), public.leave_community(uuid),
  public.community_feed(uuid, timestamptz, int), public.community_post(uuid), public.share_workout(uuid, text),
  public.shared_post(uuid), public.delete_community_post(uuid), public.high_five(uuid, boolean),
  public.add_community_comment(uuid, text), public.delete_community_comment(uuid),
  public.report_community(text, uuid, uuid), public.block_member(uuid, boolean),
  public.moderate_community(boolean, uuid, uuid), public.close_community_report(uuid),
  public.mute_community_member(uuid, uuid, boolean), public.workout_leaderboard(uuid)
  to authenticated, service_role;
