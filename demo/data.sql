-- On top of supabase/seed.sql: a full roster, a timetable, twelve weeks of training and a quarter of
-- takings. Everyone here is invented. Loaded by demo/load.sh, for local use only.
do $$
declare
  g uuid := (select id from public.gyms where is_default);
  tz text := (select timezone from public.gyms where is_default);
  today date := public.gym_today(g);
  strength uuid := (select id from public.tracks where slug = 'strength');
  engine uuid := (select id from public.tracks where slug = 'engine');
  selection uuid := (select id from public.tracks where slug = 'selection');
  owner uuid := '00000000-0000-4000-a000-000000000001';
  casey uuid := '00000000-0000-4000-a000-000000000002';
  alex uuid := '00000000-0000-4000-a000-000000000011';
  sam uuid := '00000000-0000-4000-a000-000000000012';
  coaches uuid[];
  waiver uuid := (select id from public.waivers where gym_id = g and active);
  unlimited uuid := (select id from public.membership_plans where name = 'Unlimited Monthly');
  pack uuid := (select id from public.membership_plans where name = '10 Class Pack');
  intro uuid := (select id from public.membership_plans where name = 'Two Week Intro');
  dropin uuid := (select id from public.membership_plans where name = 'Drop-in');
  prep uuid := (select id from public.programs where slug = 'selection-prep-6');
  names text[] := array['Maya Torres','Ethan Cole','Priya Shah','Marcus Webb','Hannah Lind','Diego Ramos','Olivia Hart','Noah Fields','Grace Kim',
    'Tyler Boone','Leah Novak','Andre Coleman','Sofia Marin','Jack Sutton','Nina Patel','Caleb Ross','Emma Doyle','Isaac Grant','Chloe Barnes',
    'Ryan Mercer','Zoe Lambert','Victor Hale','Amara Osei','Ben Whitaker','Tessa Quinn','Logan Pierce',
    'Mia Sandoval','Owen Clarke','Layla Haddad','Cole Bennett','Aisha Rahman','Trevor Lang','Paige Donovan','Mateo Cruz','Ivy Chen','Grant Hollis',
    'Ruby Fischer','Dylan Shaw','Naomi Wells','Felix Moreau','Kara Jensen','Elijah Stone','Lucia Romero','Sean Murphy','Talia Greene','Wes Carter',
    'Brooke Adler','Omar Farouk','June Park','Hudson Reid','Anya Volkov','Colin Frost'];
  roster int := 52;
  notes text[] := array['Moved well today.','Last set was a grind but the form held.','Shoulder felt a bit tight, kept it light.','Best I have felt in weeks.',
    'Paced the first round too hot.','Slept badly, happy to finish.','Could have gone five pounds heavier.','Grip went before my legs did.'];
  replies text[] := array['Great bar speed on those last sets. Add five pounds next week.','Nice pacing. Same start, push the final round.',
    'Smart call to keep it light. Tell me how the shoulder is on Thursday.','That is exactly the depth we want. Keep it.'];
  i int; d int; k int; person uuid; m uuid; w record; l uuid; base numeric; load numeric; ts timestamptz; n int; s record;
begin
  -- People ------------------------------------------------------------------------------------
  update public.gyms set ai_replies = true, milestone_reward = 'a Fury Co. tee' where id = g;
  update public.gym_secrets set display_seen_at = now() where gym_id = g;
  update public.display_state set show_checked_in = true, show_coach_notes = false where gym_id = g;
  update public.profiles p set full_name = v.name, phone = v.phone from (values
    (owner, 'Braydon', '555-0101'), (casey, 'Casey Morgan', '555-0102'), (alex, 'Alex Rivera', '555-0111'), (sam, 'Sam Brooks', '555-0112'),
    ('00000000-0000-4000-a000-000000000013'::uuid, 'Jordan Lee', '555-0113')) v(id, name, phone) where p.id = v.id;
  update public.profiles set emergency_contact_name = 'Dana Rivera', emergency_contact_phone = '555-0119' where id = alex;
  update public.waiver_signatures set signed_name = p.full_name from public.profiles p where p.id = user_id;
  update public.waivers set body = E'SAMPLE TEXT, to be replaced by the agreement the gym''s lawyer approves.\n\n'
    'I understand that physical training involves risk of injury. I confirm that I am physically able to take part and that I will follow '
    'my coach''s instructions.\n\nI agree to the class cancellation policy and to look after the equipment.' where id = waiver;
  insert into public.gym_legal (gym_id, support_email) values (g, 'hello@furyco.test')
    on conflict (gym_id) do update set support_email = excluded.support_email;

  for i in 1..roster + 2 loop
    person := ('00000000-0000-4000-a000-0000000001' || lpad(i::text, 2, '0'))::uuid;
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
      created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
    values ('00000000-0000-0000-0000-000000000000', person, 'authenticated', 'authenticated',
      case when i > roster then (array['riley','morgan'])[i - roster] || '.coach' else lower(replace(names[i], ' ', '.')) end || '@furyco.test',
      '', now(), '{"provider":"email","providers":["email"]}',
      jsonb_build_object('full_name', case when i > roster then (array['Riley Stone','Morgan Ellis'])[i - roster] else names[i] end),
      now() - make_interval(days => 5 + i * 6), now(), '', '', '', '');
    update public.gym_members set joined_at = now() - make_interval(days => 5 + i * 6), role = case when i > roster then 'coach' else role end where user_id = person;
    update public.profiles set phone = '555-0' || (120 + i) where id = person;
    continue when i > roster;
    insert into public.waiver_signatures (waiver_id, gym_id, user_id, signed_name, signed_at)
      values (waiver, g, person, names[i], now() - make_interval(days => 4 + i * 6));
    -- Mostly monthly members, some on packs, one of each state a manager has to deal with.
    insert into public.memberships (gym_id, user_id, plan_id, status, source, started_at, current_period_end, ends_at, credits_remaining, cancel_at_period_end, frozen_until, stripe_subscription_id)
    values (g, person, case when i % 6 = 0 then pack when i in (1, 2) then intro else unlimited end,
      case when i = 10 then 'past_due' when i = 15 then 'frozen' else 'active' end::public.membership_status, 'stripe',
      now() - make_interval(days => least(4 + i * 6, 88)),
      case when i % 6 <> 0 and i not in (1, 2) then now() + make_interval(days => 3 + i % 26) end,
      case when i % 6 = 0 then now() + interval '40 days' when i in (1, 2) then now() + interval '6 days' end,
      case when i % 6 = 0 then 3 + i % 5 end, i = 20, case when i = 15 then today + 9 end,
      case when i % 6 <> 0 and i not in (1, 2) then 'sub_demo_' || i end)
    returning id into m;
    -- Takings: a payment a month for members, one for a pack or intro.
    for k in 0..(case when i % 6 = 0 or i in (1, 2) then 0 else least(2, (i * 6) / 30) end) loop
      insert into public.payments (gym_id, user_id, kind, revenue_stream, description, plan_id, membership_id, amount_cents, fee_cents, status, stripe_payment_intent_id, paid_at)
      select g, person, case p.kind when 'recurring' then 'membership' when 'intro' then 'intro' else 'class_pack' end::public.payment_kind, 'facility', p.name, p.id, m,
        p.price_cents, round(p.price_cents * 0.029 + 30), 'succeeded', format('pi_demo_%s_%s', i, k), now() - make_interval(days => 1 + (i * 7) % 28 + k * 30, hours => i)
      from public.membership_plans p where p.id = (select plan_id from public.memberships where id = m);
    end loop;
  end loop;
  coaches := array[casey, '00000000-0000-4000-a000-000000000153'::uuid, '00000000-0000-4000-a000-000000000154'::uuid];
  insert into public.payments (gym_id, user_id, kind, revenue_stream, description, plan_id, amount_cents, status, failure_reason, stripe_payment_intent_id, created_at)
    values (g, '00000000-0000-4000-a000-000000000110', 'membership', 'facility', 'Unlimited Monthly', unlimited, 18500, 'failed', 'card_declined', 'pi_demo_failed', now() - interval '1 day');

  -- Online program: six more athletes at different points ---------------------------------------
  for i in 1..6 loop
    person := ('00000000-0000-4000-a000-0000000001' || lpad((i * 4)::text, 2, '0'))::uuid;
    insert into public.enrollments (gym_id, program_id, user_id, start_date, source) values (g, prep, person, today - (i * 5 - 3), 'comp') returning id into m;
    insert into public.payments (gym_id, user_id, kind, revenue_stream, description, program_id, enrollment_id, amount_cents, fee_cents, status, stripe_payment_intent_id, paid_at)
      values (g, person, 'program', 'digital', 'Selection Prep — 6 Week', prep, m, 14900, 462, 'succeeded', 'pi_demo_prep_' || i, now() - make_interval(days => i * 5 - 2));
    for w in select pw.workout_id, (pw.week - 1) * 7 + pw.day - 1 as offs from public.program_workouts pw where pw.program_id = prep loop
      continue when today - (i * 5 - 3) + w.offs >= today or (i <> 5 and (w.offs + i) % 7 = 0) or (i = 5 and w.offs > 8);
      insert into public.workout_logs (gym_id, user_id, workout_id, enrollment_id, performed_on, rpe, tier, duration_seconds, created_at)
        values (g, person, w.workout_id, m, today - (i * 5 - 3) + w.offs, 7, 'rx', 2700 + i * 60, now() - make_interval(days => i * 5 - 3 - w.offs, hours => 3)) returning id into l;
      insert into public.workout_log_entries (log_id, user_id, workout_item_id, exercise_id, set_index, time_seconds, distance_m, performed_on)
        select l, person, it.id, it.exercise_id, 1, 1900 + i * 45, 5200 + i * 160, today - (i * 5 - 3) + w.offs
        from public.workout_items it where it.workout_id = w.workout_id order by it.position limit 1;
      if w.offs < 14 - i then
        insert into public.coach_feedback (log_id, coach_id, body, created_at) values (l, casey, replies[1 + (w.offs + i) % 4], now() - interval '2 days');
      end if;
    end loop;
  end loop;

  -- Programming: nine more weeks behind, and something worth showing today ----------------------
  for d in 22..84 loop
    insert into public.workouts (gym_id, track_id, title, description, scheduled_date, status, publish_at, created_by)
      values (g, strength, (array['Squat Day','Pull Day','Press Day'])[1 + d % 3], 'Build to a heavy set, then accessory work.', today - d, 'published', now() - make_interval(days => d), casey)
      returning id into m;
    insert into public.workout_items (workout_id, position, section, title, exercise_id, prescription, metrics, target_sets, target_reps, target_percent_low, target_percent_high, rest_seconds)
      select m, 1, 'Strength', e.name, e.id, '5 x 5 @ 75-80%', '{load,reps,rpe}', 5, 5, 75, 80, 150
      from public.exercises e where e.gym_id = g and e.name = (array['Back Squat','Deadlift','Strict Press'])[1 + d % 3];
  end loop;
  insert into public.exercises (gym_id, name, category, cues, default_metrics) values
    (g, 'Front Squat', 'Strength', 'Elbows high, chest tall, sit between the hips.', '{load,reps}'),
    (g, 'Bench Press', 'Strength', 'Shoulder blades pinned, feet planted, bar to the lower chest.', '{load,reps}'),
    (g, 'Power Clean', 'Weightlifting', 'Patient off the floor, fast under the bar.', '{load,reps}'),
    (g, 'Push Press', 'Weightlifting', 'Dip straight down, drive through the heels.', '{load,reps}'),
    (g, 'Kettlebell Swing', 'Conditioning', 'Hinge, snap the hips, arms along for the ride.', '{reps,load}'),
    (g, 'Box Jump', 'Conditioning', 'Land soft, stand tall, step down.', '{reps}'),
    (g, 'Wall Ball', 'Conditioning', 'Full squat, catch high, one smooth motion.', '{reps,load}'),
    (g, 'Bike Erg', 'Conditioning', 'Steady legs, relaxed shoulders.', '{distance,time,pace}'),
    (g, 'Ski Erg', 'Conditioning', 'Hinge and pull with the lats.', '{distance,time,pace}'),
    (g, 'Push-up', 'Gymnastics', 'One straight line from head to heels.', '{reps}'),
    (g, 'Toes-to-bar', 'Gymnastics', 'Press down on the bar, stay tight.', '{reps}'),
    (g, 'Farmer Carry', 'Strongman', 'Tall posture, short quick steps.', '{load,distance}');
  -- Pull-ups move into a finisher with a clock, so today's session has sets, rest and a timer.
  for w in select id, scheduled_date from public.workouts where gym_id = g and track_id = strength and not is_template and scheduled_date between today - 3 and today + 7 and status = 'published' loop
    insert into public.workout_items (workout_id, position, section, title, prescription, scaling, metrics, timer_kind, timer_seconds)
      values (w.id, 3, 'Finisher', '8-Minute AMRAP', E'10 kettlebell swings\n10 box jumps\n10 push-ups', 'Step-ups for box jumps, push-ups from the knees.', '{reps}', 'amrap', 480);
  end loop;

  -- Two more programs on sale, and benchmarks to reuse -------------------------------------------
  for s in select * from (values
      ('Engine Builder — 8 Week', 'engine-builder-8', engine, 8, 4, 12900, 2, 'Build an aerobic base you can call on in any workout.', array['Long Row','Threshold Run','Mixed Intervals','Easy Hour'], array['Row','Run','Bike Erg','Run']),
      ('Barbell Base — 4 Week', 'barbell-base-4', strength, 4, 3, 7900, 3, 'Four weeks to solid positions and a heavier squat, press and pull.', array['Squat','Press','Pull'], array['Back Squat','Strict Press','Deadlift'])
    ) v(name, slug, track, weeks, days, price, pos, summary, titles, moves) loop
    insert into public.programs (gym_id, track_id, name, slug, summary, description, duration_weeks, days_per_week, price_cents, status, unlock_mode, grace_days, position)
      values (g, s.track, s.name, s.slug, s.summary, s.summary || ' Start any day you like. Each week unlocks on its first day, and you keep access for two weeks after the last session.', s.weeks, s.days, s.price, 'published', 'weekly', 14, s.pos) returning id into person;
    for k in 1..s.weeks loop for d in 1..s.days loop
      insert into public.workouts (gym_id, track_id, title, description, status, publish_at, created_by)
        values (g, s.track, format('W%s D%s — %s', k, d, s.titles[d]), 'Leave a little in the tank. The work adds up over the weeks.', 'published', now() - interval '30 days', casey) returning id into m;
      insert into public.workout_items (workout_id, position, section, title, exercise_id, prescription, metrics, target_sets, target_reps, rest_seconds)
        select m, 1, 'Main', e.name, e.id, case when s.track = strength then format('5 x %s', 8 - k) else format('%s x 4 minutes, 2 minutes easy between', 3 + k) end,
          e.default_metrics, case when s.track = strength then 5 end, case when s.track = strength then 8 - k end, case when s.track = strength then 150 end
        from public.exercises e where e.gym_id = g and e.name = s.moves[d];
      insert into public.program_workouts (program_id, week, day, workout_id) values (person, k, d, m);
    end loop; end loop;
  end loop;
  insert into public.workouts (gym_id, track_id, title, description, status, is_template, created_by) values
    (g, strength, 'Benchmark: 5RM Back Squat', 'Build to the heaviest five you can hold with good depth.', 'draft', true, casey),
    (g, engine, 'Team Saturday', 'Partner relay, one works while one rests.', 'draft', true, casey);
  update public.gym_legal set
    privacy_policy = E'SAMPLE TEXT for the demo, to be replaced by the policy the gym\'s lawyer approves.\n\nWe keep the details you give us, your bookings and the workouts you log, so we can run your membership and coach you. Coaches can see your training. We never sell your data.\n\nYou can delete your account at any time in the app under Profile.',
    terms = E'SAMPLE TEXT for the demo, to be replaced by the terms the gym\'s lawyer approves.\n\nMemberships renew each month until you cancel. Class packs expire on the date shown when you buy them. Late cancellations may use a class credit.' where gym_id = g;

  -- Timetable -----------------------------------------------------------------------------------
  delete from public.bookings where gym_id = g;
  delete from public.class_sessions where gym_id = g;
  delete from public.class_schedules where gym_id = g;
  insert into public.class_schedules (gym_id, title, track_id, coach_id, weekday, start_time, duration_minutes, capacity)
    select g, c.title, c.track, coaches[c.coach], wd, c.t, 60, c.cap from generate_series(0, 6) wd,
      (values ('Early Strength', strength, time '06:00', 12, 1), ('Engine Express', engine, time '07:30', 14, 2), ('Morning Strength', strength, time '09:00', 12, 1),
              ('Noon Engine', engine, time '12:00', 14, 3), ('Evening Strength', strength, time '17:30', 10, 1), ('Selection Work', selection, time '18:45', 10, 2)) c(title, track, t, cap, coach)
      -- Sundays are short, except when the demo is made on one: the films book an evening class.
      where wd <> 0 or c.t < time '12:30' or extract(dow from today) = 0;
  insert into public.class_sessions (gym_id, schedule_id, title, track_id, coach_id, starts_at, ends_at, capacity)
    select g, c.id, c.title, c.track_id, c.coach_id, (today + x + c.start_time) at time zone tz, (today + x + c.start_time) at time zone tz + interval '1 hour', c.capacity
    from public.class_schedules c cross join generate_series(-28, 13) x where c.gym_id = g and extract(dow from today + x) = c.weekday;

  -- Who came, who is booked. A steady scramble keeps faces moving between classes.
  k := 0;
  for s in select cs.*, (cs.starts_at at time zone tz)::date - today as day from public.class_sessions cs where cs.gym_id = g and cs.starts_at < now() + interval '7 days' order by cs.starts_at loop
    k := k + 1;
    n := case when s.day < 0 then 5 + (k * 5) % 6 when s.day = 0 then 9 + (k * 3) % 4 when s.day = 1 then 6 + (k * 3) % 5 else greatest(1, 7 - s.day + (k * 5) % 3) end;
    if s.day = 0 and s.title = 'Evening Strength' then n := 10; end if;
    if s.day = 0 and s.title = 'Noon Engine' then n := 9; end if;
    for i in 1..least(n, s.capacity) loop
      person := ('00000000-0000-4000-a000-0000000001' || lpad((1 + (k * 11 + i * 7) % roster)::text, 2, '0'))::uuid;
      continue when person in ('00000000-0000-4000-a000-000000000115', '00000000-0000-4000-a000-000000000124') and s.day > -16;
      insert into public.bookings (gym_id, session_id, user_id, status, booked_at, checked_in_at, checked_in_by)
        values (g, s.id, person, case when s.starts_at < now() then case when i = 7 then 'no_show' else 'attended' end else 'booked' end::public.booking_status,
          s.starts_at - interval '20 hours' - make_interval(mins => i * 7),
          case when s.starts_at < now() and i <> 7 then s.starts_at - make_interval(mins => i) end, case when s.starts_at < now() and i <> 7 then s.coach_id end)
        on conflict do nothing;
    end loop;
    if s.day < 0 and s.title = 'Early Strength' and extract(dow from today + s.day) in (1, 3, 5) then
      insert into public.bookings (gym_id, session_id, user_id, status, membership_id, booked_at, checked_in_at, checked_in_by)
        values (g, s.id, alex, 'attended', (select id from public.memberships where user_id = alex limit 1), s.starts_at - interval '1 day', s.starts_at - interval '4 minutes', s.coach_id);
    end if;
    if s.day = 0 and s.title = 'Evening Strength' then
      update public.class_sessions set capacity = (select count(*) from public.bookings b where b.session_id = s.id) where id = s.id;
      insert into public.bookings (gym_id, session_id, user_id, status, booked_at) values (g, s.id, sam, 'waitlisted', now() - interval '2 hours');
    end if;
  end loop;

  -- People are arriving for the next class: most are checked in, a few are still on their way.
  update public.bookings b set status = 'attended', checked_in_at = now() - make_interval(mins => x.n::int * 2), checked_in_by = casey
    from (select b.id, row_number() over (order by b.id) n from public.bookings b join public.class_sessions c on c.id = b.session_id
          where c.gym_id = g and c.title = 'Morning Strength' and (c.starts_at at time zone tz)::date = today and b.status in ('booked', 'attended', 'no_show')) x
    where b.id = x.id and x.n <= 6;
  update public.bookings b set status = 'booked', checked_in_at = null, checked_in_by = null from public.class_sessions c
    where c.id = b.session_id and c.title = 'Morning Strength' and (c.starts_at at time zone tz)::date = today and b.status = 'no_show';

  -- Training logs for the roster ----------------------------------------------------------------
  for i in 1..24 loop
    person := ('00000000-0000-4000-a000-0000000001' || lpad(i::text, 2, '0'))::uuid;
    base := 95 + (i * 37) % 130;
    for w in select wo.id, today - wo.scheduled_date as ago, it.id as item, it.exercise_id, it.title from public.workouts wo join public.workout_items it on it.workout_id = wo.id and it.position = 1
        where wo.gym_id = g and wo.track_id = strength and wo.status = 'published' and not wo.is_template and wo.scheduled_date between today - 45 and today and (today - wo.scheduled_date + i * 2) % 5 < 2 loop
      load := round((base * case w.title when 'Deadlift' then 1.35 when 'Strict Press' then 0.5 else 1 end + (45 - w.ago) * 0.6) / 5) * 5;
      ts := now() - make_interval(days => w.ago, mins => i * 11);
      insert into public.workout_logs (gym_id, user_id, workout_id, performed_on, rpe, tier, notes, duration_seconds, created_at)
        values (g, person, w.id, today - w.ago, 7 + (i % 4) * 0.5, case when i % 5 = 0 then 'scaled' else 'rx' end, case when (i + w.ago) % 2 = 0 then notes[1 + (i + w.ago) % 8] end, 2900 + i * 43, ts) returning id into l;
      insert into public.workout_log_entries (log_id, user_id, workout_item_id, exercise_id, set_index, load, load_unit, reps, performed_on, is_pr)
        select l, person, w.item, w.exercise_id, x, load, 'lb', 5, today - w.ago, w.ago < 3 and x = 1 and i % 3 = 0 from generate_series(1, 5) x;
      if w.ago > 0 and (w.ago > 2 or i % 3 <> 0) then
        insert into public.coach_feedback (log_id, coach_id, body, created_at) values (l, coaches[1 + i % 3], replies[1 + (i + w.ago) % 4], ts + interval '5 hours');
      end if;
    end loop;
  end loop;

  -- Alex, the athlete whose phone we show ------------------------------------------------------
  delete from public.workout_logs where user_id = alex and enrollment_id is null;
  update public.workout_logs set created_at = performed_on + time '19:00' where user_id = alex;
  for w in select wo.id, today - wo.scheduled_date as ago, it.id as item, it.exercise_id, it.title from public.workouts wo join public.workout_items it on it.workout_id = wo.id and it.position = 1
      where wo.gym_id = g and wo.track_id = strength and wo.status = 'published' and not wo.is_template and wo.scheduled_date between today - 84 and today - 1 and (today - wo.scheduled_date) % 7 not in (0, 3, 5) order by wo.scheduled_date loop
    load := round((case w.title when 'Deadlift' then 325 when 'Strict Press' then 130 else 245 end * (1 - 0.0023 * w.ago) - (w.ago % 2) * 5) / 5) * 5;
    insert into public.workout_logs (gym_id, user_id, workout_id, performed_on, rpe, tier, notes, duration_seconds, created_at)
      values (g, alex, w.id, today - w.ago, 7.5, 'rx', case when w.ago % 4 = 0 then notes[1 + w.ago % 8] end, 3000 + (w.ago * 37) % 700, now() - make_interval(days => w.ago)) returning id into l;
    insert into public.workout_log_entries (log_id, user_id, workout_item_id, exercise_id, set_index, load, load_unit, reps, performed_on, is_pr)
      select l, alex, w.item, w.exercise_id, x, load, 'lb', 5, today - w.ago,
        x = 1 and load > coalesce((select max(e.load) from public.workout_log_entries e where e.user_id = alex and e.exercise_id = w.exercise_id and e.log_id <> l), load) from generate_series(1, 5) x;
    if w.ago % 6 < 2 then
      insert into public.coach_feedback (log_id, coach_id, body, created_at) values (l, casey, replies[1 + w.ago % 4], now() - make_interval(days => w.ago) + interval '4 hours');
    end if;
  end loop;
  -- A benchmark, repeated: 2k row, 25 seconds faster in ten weeks.
  for i in 1..3 loop
    d := (array[80, 47, 12])[i];
    insert into public.workouts (gym_id, track_id, title, description, scheduled_date, status, publish_at, created_by)
      values (g, engine, 'Benchmark: 2k Row', 'All-out 2,000m row for time.', today - d, 'published', now() - make_interval(days => d), casey) returning id into m;
    insert into public.workout_items (workout_id, position, section, title, exercise_id, prescription, metrics, benchmark_name, timer_kind)
      select m, 1, 'Test', '2k Row', e.id, '2,000m for time', '{benchmark,time,pace,rpe}', '2k Row', 'for_time' from public.exercises e where e.gym_id = g and e.name = 'Row' returning id into l;
    insert into public.workout_logs (gym_id, user_id, workout_id, performed_on, rpe, tier) values (g, alex, m, today - d, 9.5, 'rx') returning id into person;
    insert into public.workout_log_entries (log_id, user_id, workout_item_id, exercise_id, benchmark_name, time_seconds, performed_on)
      select person, alex, l, e.id, '2k Row', (array[462, 449, 437])[i], today - d from public.exercises e where e.gym_id = g and e.name = 'Row';
  end loop;

  -- Movement videos ------------------------------------------------------------------------------
  update public.exercises set video_url = 'https://www.youtube.com/results?search_query=' || replace(lower(name), ' ', '+') || '+technique' where gym_id = g;
  update public.workout_items i set video_url = e.video_url from public.exercises e where e.id = i.exercise_id and e.gym_id = g;

  -- Fury Hub ------------------------------------------------------------------------------------
  delete from public.hub_posts where gym_id = g;
  insert into public.hub_posts (gym_id, kind, title, body, link, duration, ends_on, published, created_at) values
    (g, 'announcement', 'New Year schedule', 'One 8:00 AM team workout on Jan 1. No evening classes.', null, null, today + 12, true, now() - interval '2 hours'),
    (g, 'video', 'Ruck gear breakdown', 'What to carry, how to pack it, and what to leave at home.', 'https://www.youtube.com/results?search_query=how+to+pack+a+ruck', '12:04', null, true, now() - interval '1 day'),
    (g, 'shop', 'Shop merch', 'Tees, hoodies and wraps.', 'https://example.com/', null, null, true, now() - interval '3 days'),
    (g, 'offer', 'Member offer', '15% off recovery at Kinetic PT', 'https://example.com/', null, today + 40, true, now() - interval '4 days'),
    (g, 'video', 'Pacing the 2k row', 'Coach Casey on splits and where to hold back.', 'https://www.youtube.com/results?search_query=2k+row+pacing', '8:31', null, true, now() - interval '9 days'),
    (g, 'announcement', 'In-house competition', 'Teams of three, sign up at the desk.', null, null, null, false, now() - interval '1 hour');

  -- Community ------------------------------------------------------------------------------------
  insert into public.community_members (gym_id, user_id, on_tv, joined_at)
    select g, p.id, true, now() - interval '30 days' from public.profiles p
    where p.id in (alex, casey) or p.id::text like '00000000-0000-4000-a000-0000000001%' on conflict do nothing;
  -- The latest workouts of the roster, spread over the last two days, and Alex's last one.
  insert into public.community_posts (gym_id, user_id, log_id, caption, created_at)
    select g, x.user_id, x.id,
      (array['Felt strong today.', null, 'That last set was a fight.', 'Back after two weeks off. Humbling!', null, 'Two years in the making.', null, 'Who is in for tomorrow?'])[1 + (x.n::int - 1) % 8],
      now() - make_interval(mins => x.n::int * x.n::int * 7 + 12)
    from (select l.*, row_number() over (order by l.pr desc, l.performed_on desc, l.user_id) n
          from (select distinct on (o.user_id) o.id, o.user_id, o.performed_on, exists (select 1 from public.workout_log_entries e where e.log_id = o.id and e.is_pr) as pr
                from public.workout_logs o join public.community_members m on m.user_id = o.user_id and m.gym_id = g
                where o.enrollment_id is null order by o.user_id, o.performed_on desc) l) x where x.n <= 18 or x.user_id = alex;
  update public.community_posts set heart_rate = 128 + abs(hashtext(id::text)) % 35, calories = 340 + abs(hashtext(id::text)) % 260, effort_from = 'apple' where gym_id = g and abs(hashtext(log_id::text)) % 3 = 0;
  insert into public.community_high_fives (post_id, gym_id, user_id)
    select p.id, g, m.user_id from public.community_posts p join public.community_members m on m.gym_id = g
    where p.gym_id = g and m.user_id <> p.user_id and abs(hashtext(p.id::text || m.user_id::text)) % 10 < 4;
  insert into public.community_comments (post_id, gym_id, user_id, body, created_at)
    select p.id, g, m.user_id, (array['Huge!', 'So solid today.', 'Saw that last rep. Wow.', 'Next stop: ten more pounds.', 'Great depth on those.', 'See you tomorrow!'])[1 + abs(hashtext(m.user_id::text || p.id::text)) % 6],
      least(now(), p.created_at + make_interval(mins => 4 + abs(hashtext(m.user_id::text)) % 40))
    from public.community_posts p join public.community_members m on m.gym_id = g
    where p.gym_id = g and m.user_id <> p.user_id and abs(hashtext(m.user_id::text || p.id::text)) % 100 < 8;
  update public.display_state set show_results = true where gym_id = g;
  -- Something for the staff to decide about.
  insert into public.community_comments (post_id, gym_id, user_id, body, created_at)
    select p.id, g, m.user_id, 'Selling two pairs of lifters, message me. Best price in town!', now() - interval '50 minutes'
    from public.community_posts p, public.community_members m where p.gym_id = g and m.gym_id = g and m.user_id not in (p.user_id, alex, casey)
    order by p.created_at offset 3 limit 1 returning id, user_id into l, person;
  insert into public.community_reports (gym_id, reporter_id, author_id, comment_id, quoted, reason, created_at)
    select g, m.user_id, person, l, 'Selling two pairs of lifters, message me. Best price in town!', 'spam', now() - make_interval(mins => 40 - 9 * row_number() over ()::int)
    from (select user_id from public.community_members where gym_id = g and user_id not in (person, alex, casey) order by user_id limit 2) m;

  -- Money in the bank, and the staff change log ------------------------------------------------
  delete from public.payouts where gym_id = g;
  insert into public.payouts (gym_id, stripe_payout_id, amount_cents, status, arrival_date)
    select g, 'po_demo_' || x, 78000 + (x * 13700) % 41000, 'paid', today - x * 7 + 3 from generate_series(1, 6) x;
  update public.payments set created_at = paid_at where paid_at is not null;
  -- Everyone has had the reward they earned, except two.
  insert into public.milestone_rewards (gym_id, user_id, visits, reward, given_at, given_by)
    select g, b.user_id, 20, 'a Fury Co. tee', now() - interval '3 days', casey from public.bookings b where b.gym_id = g and b.status = 'attended'
    group by b.user_id having count(*) >= 20 order by b.user_id offset 2;
  update public.gym_members set joined_at = now() - interval '400 days' where user_id in (owner, casey);
  update public.gym_members set joined_at = now() - interval '90 days' where user_id in (alex, sam);
  delete from public.audit_log where entity = 'gym_members' or details::text like '%joined_at%';
  update public.audit_log set actor_id = owner, created_at = now() - make_interval(mins => ((select max(id) from public.audit_log) - id)::int * 97 + 20);
end $$;

