-- Saves a workout, its blocks and its place in a program together, or not at all. The console used to
-- save them one request at a time, so a failure partway could leave a published workout with blocks missing.
--
-- It runs as the person calling it, so row-level security still decides who may write.
-- Blocks keep their ids, because athletes' logged results point at them. Their order is the order given.
create function public.save_workout(
  p_gym uuid, p_workout jsonb, p_items jsonb, p_id uuid default null,
  p_program uuid default null, p_week int default null, p_day int default null)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_new public.workouts := jsonb_populate_record(null::public.workouts, p_workout);
  v_id uuid := p_id;
  v_kept int;
begin
  if v_id is null then
    insert into public.workouts
      (gym_id, title, track_id, scheduled_date, description, coach_notes, is_template, status, publish_at, created_by)
    values
      (p_gym, v_new.title, v_new.track_id, v_new.scheduled_date, v_new.description, v_new.coach_notes,
       coalesce(v_new.is_template, false), v_new.status, v_new.publish_at, (select auth.uid()))
    returning id into v_id;
  else
    -- Holds the workout until the end, so two people saving it take turns.
    update public.workouts set
      title = v_new.title, track_id = v_new.track_id, scheduled_date = v_new.scheduled_date,
      description = v_new.description, coach_notes = v_new.coach_notes,
      is_template = coalesce(v_new.is_template, false), status = v_new.status, publish_at = v_new.publish_at
    where id = v_id and gym_id = p_gym;
    if not found then raise exception 'workout_not_found'; end if;
  end if;

  delete from public.workout_items i
  where i.workout_id = v_id
    and not exists (select 1 from jsonb_array_elements(p_items) e where (e ->> 'id')::uuid = i.id);

  update public.workout_items i set
    position = e.n, section = b.section, title = b.title, exercise_id = b.exercise_id,
    prescription = b.prescription, scaling = b.scaling, notes = b.notes, video_url = b.video_url,
    metrics = coalesce(b.metrics, '{}'), benchmark_name = b.benchmark_name,
    timer_kind = b.timer_kind, timer_seconds = b.timer_seconds, timer_rounds = b.timer_rounds,
    timer_rest_seconds = b.timer_rest_seconds, target_sets = b.target_sets, target_reps = b.target_reps,
    target_percent_low = b.target_percent_low, target_percent_high = b.target_percent_high, rest_seconds = b.rest_seconds
  from jsonb_array_elements(p_items) with ordinality e(item, n)
  cross join lateral jsonb_populate_record(null::public.workout_items, e.item) b
  where i.id = b.id and i.workout_id = v_id;
  get diagnostics v_kept = row_count;
  -- A block that is no longer in this workout was removed by someone else since the page was opened.
  if v_kept <> (select count(*) from jsonb_array_elements(p_items) e where e ->> 'id' is not null) then
    raise exception 'workout_changed';
  end if;

  insert into public.workout_items
    (workout_id, position, section, title, exercise_id, prescription, scaling, notes, video_url, metrics, benchmark_name,
     timer_kind, timer_seconds, timer_rounds, timer_rest_seconds, target_sets, target_reps,
     target_percent_low, target_percent_high, rest_seconds)
  select v_id, e.n, b.section, b.title, b.exercise_id, b.prescription, b.scaling, b.notes, b.video_url,
    coalesce(b.metrics, '{}'), b.benchmark_name, b.timer_kind, b.timer_seconds, b.timer_rounds, b.timer_rest_seconds,
    b.target_sets, b.target_reps, b.target_percent_low, b.target_percent_high, b.rest_seconds
  from jsonb_array_elements(p_items) with ordinality e(item, n)
  cross join lateral jsonb_populate_record(null::public.workout_items, e.item) b
  where b.id is null;

  if p_program is not null and p_week is not null and p_day is not null then
    insert into public.program_workouts (program_id, week, day, workout_id)
    values (p_program, p_week, p_day, v_id)
    on conflict (program_id, week, day) do update set workout_id = excluded.workout_id;
  end if;
  return v_id;
end $$;
revoke all on function public.save_workout(uuid, jsonb, jsonb, uuid, uuid, int, int) from public, anon;
grant execute on function public.save_workout(uuid, jsonb, jsonb, uuid, uuid, int, int) to authenticated, service_role;
