-- Members can connect their WHOOP account. The website reads their workouts and recovery from WHOOP when
-- the app asks, and stores neither: WHOOP does not allow permanent copies. Only two things are kept:
--   * whoop_connections: the keys WHOOP issued, encrypted by the website (apps/web/src/lib/whoop.ts).
--   * on a post, the numbers its author chose to add. They go when the author disconnects.

create table public.whoop_connections (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  -- Encrypted access and refresh keys. The database cannot read them.
  tokens text not null,
  -- Changes with the keys, so a request can tell whether they are still the ones it read.
  version uuid not null default gen_random_uuid(),
  expires_at timestamptz not null,
  -- WHOOP cancels a refresh key once it is used, so only one request may renew it at a time.
  renewing_until timestamptz,
  created_at timestamptz not null default now()
);
-- For the website's server only: no policies, and no access for members or staff.
alter table public.whoop_connections enable row level security;
revoke all on public.whoop_connections from anon, authenticated;
grant all on public.whoop_connections to service_role;

alter table public.community_posts
  add column strain numeric(3, 1) check (strain between 0 and 21),
  add column effort_from text check (effort_from in ('apple', 'whoop'));
update public.community_posts set effort_from = 'apple' where heart_rate is not null or calories is not null;
alter table public.community_posts
  -- WHOOP's numbers are always shown as WHOOP's.
  add constraint community_posts_effort_source check (
    (effort_from is not null) = (num_nonnulls(heart_rate, calories, strain) > 0) and (strain is null or effort_from = 'whoop'));

-- As before, plus strain and where the numbers came from.
create or replace function private.community_post_json(p_post public.community_posts, p_viewer uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', p_post.id, 'user_id', p_post.user_id, 'name', private.short_name(p.full_name),
    'is_staff', private.community_staff(p_post.user_id, p_post.gym_id),
    'is_mine', p_post.user_id = p_viewer,
    'created_at', p_post.created_at, 'caption', p_post.caption,
    'workout_title', w.title, 'track', t.name, 'track_color', t.color,
    'performed_on', l.performed_on, 'tier', l.tier, 'duration_seconds', l.duration_seconds,
    'heart_rate', p_post.heart_rate, 'calories', p_post.calories, 'strain', p_post.strain, 'effort_from', p_post.effort_from,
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

-- As before, plus strain and where the numbers came from. Sharing again without them takes them off.
drop function public.share_workout(uuid, text, int, int);
create function public.share_workout(
  p_log uuid, p_caption text default null, p_heart_rate int default null, p_calories int default null, p_strain numeric default null, p_effort_from text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_log public.workout_logs;
  v_from text := case when num_nonnulls(p_heart_rate, p_calories, p_strain) > 0 then coalesce(p_effort_from, 'apple') end;
  v_id uuid;
begin
  select * into v_log from public.workout_logs where id = p_log and user_id = auth.uid();
  if not found then raise exception 'log_not_found'; end if;
  perform private.community_viewer(v_log.gym_id, true);
  insert into public.community_posts (gym_id, user_id, log_id, caption, heart_rate, calories, strain, effort_from)
    values (v_log.gym_id, v_log.user_id, v_log.id, private.community_text(v_log.gym_id, p_caption), p_heart_rate, p_calories, p_strain, v_from)
    on conflict (log_id) do update set caption = excluded.caption, heart_rate = excluded.heart_rate, calories = excluded.calories,
      strain = excluded.strain, effort_from = excluded.effort_from where community_posts.removed_at is null
    returning id into v_id;
  -- Taken down by staff: sharing it again would put it back.
  if v_id is null then raise exception 'community_removed'; end if;
  return v_id;
end $$;
revoke all on function public.share_workout(uuid, text, int, int, numeric, text) from public, anon;
grant execute on function public.share_workout(uuid, text, int, int, numeric, text) to authenticated, service_role;

-- Disconnecting forgets the keys and takes WHOOP's numbers off what the member shared. One step, so
-- neither can be left behind.
create function public.forget_whoop(p_user uuid)
returns void language sql security definer set search_path = '' as $$
  update public.community_posts set heart_rate = null, calories = null, strain = null, effort_from = null where user_id = p_user and effort_from = 'whoop';
  delete from public.whoop_connections where user_id = p_user;
$$;
revoke all on function public.forget_whoop(uuid) from public, anon, authenticated;
grant execute on function public.forget_whoop(uuid) to service_role;
