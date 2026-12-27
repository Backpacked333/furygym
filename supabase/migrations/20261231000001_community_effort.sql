-- A member can add two numbers from their watch to a workout they share: average heart rate and active
-- calories. The app reads them from Apple Health on the phone and sends them only when the member
-- switches that on for this post. Nothing else from Apple Health reaches the server, and the gym's
-- screens never show these.
alter table public.community_posts
  add column heart_rate int check (heart_rate between 30 and 250),
  add column calories int check (calories between 1 and 9999);

-- As before, plus the two numbers.
create or replace function private.community_post_json(p_post public.community_posts, p_viewer uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', p_post.id, 'user_id', p_post.user_id, 'name', private.short_name(p.full_name),
    'is_staff', private.community_staff(p_post.user_id, p_post.gym_id),
    'is_mine', p_post.user_id = p_viewer,
    'created_at', p_post.created_at, 'caption', p_post.caption,
    'workout_title', w.title, 'track', t.name, 'track_color', t.color,
    'performed_on', l.performed_on, 'tier', l.tier, 'duration_seconds', l.duration_seconds,
    'heart_rate', p_post.heart_rate, 'calories', p_post.calories,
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

-- As before, plus the two numbers. Sharing again without them takes them off.
drop function public.share_workout(uuid, text);
create function public.share_workout(p_log uuid, p_caption text default null, p_heart_rate int default null, p_calories int default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_log public.workout_logs;
  v_id uuid;
begin
  select * into v_log from public.workout_logs where id = p_log and user_id = auth.uid();
  if not found then raise exception 'log_not_found'; end if;
  perform private.community_viewer(v_log.gym_id, true);
  insert into public.community_posts (gym_id, user_id, log_id, caption, heart_rate, calories)
    values (v_log.gym_id, v_log.user_id, v_log.id, private.community_text(v_log.gym_id, p_caption), p_heart_rate, p_calories)
    on conflict (log_id) do update set caption = excluded.caption, heart_rate = excluded.heart_rate, calories = excluded.calories where community_posts.removed_at is null
    returning id into v_id;
  -- Taken down by staff: sharing it again would put it back.
  if v_id is null then raise exception 'community_removed'; end if;
  return v_id;
end $$;

revoke all on function public.share_workout(uuid, text, int, int) from public, anon;
grant execute on function public.share_workout(uuid, text, int, int) to authenticated, service_role;
