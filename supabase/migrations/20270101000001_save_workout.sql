-- Saving a workout in one transaction. The console used to write the workout and then its blocks one
-- request at a time, so athletes and the gym display could read a published workout with blocks
-- missing, and a request that failed half way left it like that.
--
-- p_workout holds columns of workouts: with an id that workout is changed, without one it is added.
-- Published with no publish_at means "now"; a workout that is already live keeps the time it went live.
-- p_items holds columns of workout_items, in order. Blocks that carry an id keep it, so logged results
-- stay attached; blocks of this workout that are not in the list are removed.
-- With p_program, p_week and p_day the workout also takes that place in the program.
--
-- Security invoker: row-level security applies to every statement, as it did to the separate requests.
create function public.save_workout(
  p_gym uuid,
  p_workout jsonb,
  p_items jsonb,
  p_program uuid default null,
  p_week int default null,
  p_day int default null
)
returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_new public.workouts := jsonb_populate_record(null::public.workouts, p_workout);
  v_current public.workouts;
  v_id uuid := v_new.id;
  v_updated int;
begin
  if not public.is_staff(p_gym) then raise exception 'forbidden' using errcode = '42501'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' then raise exception 'invalid_items'; end if;

  if v_id is not null then
    -- Two saves of the same workout, or a save and an athlete logging it, take turns.
    select * into v_current from public.workouts where id = v_id and gym_id = p_gym for update;
    if not found then raise exception 'workout_not_found'; end if;
  end if;

  if v_new.status = 'published' and v_new.publish_at is null then
    v_new.publish_at := case
      when v_current.status = 'published' and v_current.publish_at <= clock_timestamp() then v_current.publish_at
      else now()
    end;
  end if;

  if v_id is null then
    insert into public.workouts
      (gym_id, track_id, title, description, coach_notes, scheduled_date, status, publish_at, is_template, created_by)
    values
      (p_gym, v_new.track_id, v_new.title, v_new.description, v_new.coach_notes, v_new.scheduled_date,
       v_new.status, v_new.publish_at, v_new.is_template, (select auth.uid()))
    returning id into v_id;
  else
    update public.workouts set
      track_id = v_new.track_id,
      title = v_new.title,
      description = v_new.description,
      coach_notes = v_new.coach_notes,
      scheduled_date = v_new.scheduled_date,
      status = v_new.status,
      publish_at = v_new.publish_at,
      is_template = v_new.is_template
    where id = v_id;
  end if;

  delete from public.workout_items w
  where w.workout_id = v_id
    and not exists (
      select 1 from jsonb_populate_recordset(null::public.workout_items, p_items) i where i.id = w.id);

  update public.workout_items w set
    position = e.n,
    section = i.section,
    title = i.title,
    exercise_id = i.exercise_id,
    prescription = i.prescription,
    scaling = i.scaling,
    notes = i.notes,
    video_url = i.video_url,
    metrics = i.metrics,
    benchmark_name = i.benchmark_name,
    timer_kind = i.timer_kind,
    timer_seconds = i.timer_seconds,
    timer_rounds = i.timer_rounds,
    timer_rest_seconds = i.timer_rest_seconds,
    target_sets = i.target_sets,
    target_reps = i.target_reps,
    target_percent_low = i.target_percent_low,
    target_percent_high = i.target_percent_high,
    rest_seconds = i.rest_seconds
  from jsonb_array_elements(p_items) with ordinality e (block, n)
  cross join lateral jsonb_populate_record(null::public.workout_items, e.block) i
  where w.id = i.id and w.workout_id = v_id;
  get diagnostics v_updated = row_count;

  -- An id that is not a block of this workout, or is listed twice, would otherwise lose that block unnoticed.
  if v_updated <> (
    select count(i.id) from jsonb_populate_recordset(null::public.workout_items, p_items) i
  ) then raise exception 'workout_item_not_found'; end if;

  insert into public.workout_items
    (workout_id, position, section, title, exercise_id, prescription, scaling, notes, video_url, metrics,
     benchmark_name, timer_kind, timer_seconds, timer_rounds, timer_rest_seconds, target_sets, target_reps,
     target_percent_low, target_percent_high, rest_seconds)
  select
    v_id, e.n, i.section, i.title, i.exercise_id, i.prescription, i.scaling, i.notes, i.video_url, i.metrics,
    i.benchmark_name, i.timer_kind, i.timer_seconds, i.timer_rounds, i.timer_rest_seconds, i.target_sets, i.target_reps,
    i.target_percent_low, i.target_percent_high, i.rest_seconds
  from jsonb_array_elements(p_items) with ordinality e (block, n)
  cross join lateral jsonb_populate_record(null::public.workout_items, e.block) i
  where i.id is null
  order by e.n;

  if p_program is not null and p_week is not null and p_day is not null then
    insert into public.program_workouts (program_id, week, day, workout_id)
    values (p_program, p_week, p_day, v_id)
    on conflict (program_id, week, day) do update set workout_id = excluded.workout_id;
  end if;

  return v_id;
end $$;

revoke all on function public.save_workout(uuid, jsonb, jsonb, uuid, int, int) from public, anon;
grant execute on function public.save_workout(uuid, jsonb, jsonb, uuid, int, int) to authenticated, service_role;
