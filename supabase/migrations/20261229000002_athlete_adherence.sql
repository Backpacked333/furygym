-- How much of an athlete's scheduled training was logged, for the coach's athlete page.
-- Counts what the athlete's own Progress screen counts: the unlocked days of public.my_calendar.
create function public.athlete_adherence(p_gym uuid, p_user uuid, p_days int default 84)
returns table (scheduled int, completed int)
language sql stable security definer set search_path = '' as $$
  with due as (
    select exists (
      select 1 from public.workout_logs l where l.workout_id = w.id and l.user_id = p_user and l.enrollment_id is null
    ) as logged
    from public.workouts w
    where w.gym_id = p_gym
      and w.scheduled_date between public.gym_today(p_gym) - (p_days - 1) and public.gym_today(p_gym)
      and w.status = 'published' and w.publish_at <= now() and not w.is_template
      and private.has_facility_access(p_user, p_gym)
    union all
    select exists (
      select 1 from public.workout_logs l where l.workout_id = w.id and l.user_id = p_user and l.enrollment_id = e.id
    )
    from public.enrollments e
    join public.program_workouts pw on pw.program_id = e.program_id
    join public.workouts w on w.id = pw.workout_id
    where e.gym_id = p_gym and e.user_id = p_user and e.status = 'active'
      and exists (select 1 from public.gym_members m where m.gym_id = p_gym and m.user_id = p_user and m.status = 'active')
      and e.start_date + (pw.week - 1) * 7 + (pw.day - 1) between public.gym_today(p_gym) - (p_days - 1) and public.gym_today(p_gym)
      and w.status = 'published' and w.publish_at <= now()
      and public.gym_today(p_gym) <= e.expires_at
  )
  select count(*)::int, (count(*) filter (where logged))::int from due where public.is_staff(p_gym);
$$;
revoke all on function public.athlete_adherence(uuid, uuid, int) from public, anon;
grant execute on function public.athlete_adherence(uuid, uuid, int) to authenticated, service_role;
