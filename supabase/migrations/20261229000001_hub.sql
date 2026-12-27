-- Hyrox Hub: what the gym wants its athletes to see, reached from Today in the app.
-- Announcements, videos on YouTube, member offers and a link to the shop. Nothing is sold here.

create table public.hub_posts (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  kind text not null check (kind in ('announcement', 'video', 'offer', 'shop')),
  title text not null check (length(btrim(title)) between 1 and 80),
  body text check (length(body) <= 600),
  -- Opened in the browser. Web links only, so a post can never open another app on the phone.
  link text check (link ~* '^https://[^[:space:]]+$' and length(link) <= 500),
  -- For a video, as shown on its picture: "12:04".
  duration text check (duration ~ '^([0-9]{1,2}:)?[0-9]{1,2}:[0-9]{2}$'),
  published boolean not null default true,
  -- The last day it shows, on the gym's calendar. Null: until taken down.
  ends_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- A video or a shop without somewhere to go would be a button that does nothing.
  check (kind not in ('video', 'shop') or link is not null)
);
create index hub_posts_gym on public.hub_posts (gym_id, created_at desc);
create trigger hub_posts_updated before update on public.hub_posts
  for each row execute function private.set_updated_at();

alter table public.hub_posts enable row level security;
create policy hub_posts_member_read on public.hub_posts for select to authenticated
  using (
    public.is_member(gym_id) and published
    and (ends_on is null or ends_on >= (now() at time zone (select g.timezone from public.gyms g where g.id = gym_id))::date)
  );
create policy hub_posts_staff_read on public.hub_posts for select to authenticated
  using (public.is_staff(gym_id));
create policy hub_posts_staff_insert on public.hub_posts for insert to authenticated
  with check (public.is_staff(gym_id));
create policy hub_posts_staff_update on public.hub_posts for update to authenticated
  using (public.is_staff(gym_id)) with check (public.is_staff(gym_id));
create policy hub_posts_staff_delete on public.hub_posts for delete to authenticated
  using (public.is_staff(gym_id));
revoke all on public.hub_posts from anon, authenticated;
grant select, insert, update, delete on public.hub_posts to authenticated;
grant all on public.hub_posts to service_role;
