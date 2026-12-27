-- The members page now filters by this list, so it has to be the whole list. It used to stop at 50.
create or replace function public.quiet_members(p_gym uuid, p_days int default 14)
returns table (user_id uuid, full_name text, email text, last_visit timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.id, p.full_name, p.email, seen.last_visit
  from public.profiles p
  join lateral (
    select min(m.started_at) as since from public.memberships m
    where m.user_id = p.id and m.gym_id = p_gym and m.status = 'active'
  ) member on member.since < now() - make_interval(days => p_days)
  left join lateral (
    select max(coalesce(b.checked_in_at, s.starts_at)) as last_visit
    from public.bookings b join public.class_sessions s on s.id = b.session_id
    where b.user_id = p.id and b.gym_id = p_gym and b.status = 'attended'
  ) seen on true
  where public.is_staff(p_gym)
    and (seen.last_visit is null or seen.last_visit < now() - make_interval(days => p_days))
  order by seen.last_visit nulls first, p.full_name;
$$;
