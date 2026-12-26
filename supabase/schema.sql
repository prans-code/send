-- Run in your Supabase project: SQL Editor > New query > paste > Run. Safe to run again: it changes no log entries.
-- One table holds every log entry. Row Level Security means each signed-in
-- person can only read and write their own rows, and only invited people can write.
create table if not exists public.entries (
  id       text primary key,       -- the app adds the account to the id, so two people never share one
  user_id  uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind     text not null,          -- climb, hang, train, food, dish, move, me, check, act, hangs, serving, proj, niggle
  upd      bigint not null,        -- last change, milliseconds since 1970
  deleted  boolean not null default false,
  body     jsonb not null default '{}'::jsonb
);
create index if not exists entries_user_idx on public.entries(user_id);
alter table public.entries enable row level security;

-- Who may use Send. Friends who open the invite link (below) are added by themselves; you can also add a Google email by hand.
-- ai = may use the meal photo and the AI climb breakdown.
create table if not exists public.invites (
  email    text primary key,
  ai       boolean not null default false,
  added    timestamptz not null default now()
);
alter table public.invites enable row level security;
-- everyone who already has an account the first time this runs stays in, with the AI on
insert into public.invites (email, ai)
  select lower(email), true from auth.users where email is not null and not exists (select 1 from public.invites)
  on conflict do nothing;

-- the signed-in person's own invitation: 'no', 'yes' or 'ai'
create or replace function public.my_invite() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select case when i.ai then 'ai' else 'yes' end
    from auth.users u join public.invites i on lower(trim(i.email)) = lower(u.email)
    where u.id = auth.uid() and u.email_confirmed_at is not null order by i.ai desc limit 1), 'no');
$$;

-- The invite link: whoever opens it and signs in with a confirmed email is added to invites, AI off.
-- The secret part is made here, in your database, so it is never in the code.
-- New link (the old one stops working): update public.invite_link set code = default;   No link at all: delete the row.
create table if not exists public.invite_link (
  code     text primary key default replace(gen_random_uuid()::text, '-', '') check (length(code) >= 16)
);
alter table public.invite_link enable row level security;
revoke all on public.invite_link from anon, authenticated;
insert into public.invite_link select where not exists (select 1 from public.invite_link);

create or replace function public.join_send(p_code text) returns text
language plpgsql security definer set search_path = '' as $$
declare mail text;
begin
  select lower(u.email) into mail from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null;
  if mail is not null and public.my_invite() = 'no' and exists (select 1 from public.invite_link l where l.code = p_code) then
    insert into public.invites (email) values (mail) on conflict do nothing;
  end if;
  return public.my_invite();
end $$;

-- Weekly summaries, only from people who switch sharing on. sharers links an account to its random id, so that switching
-- off, or deleting the account, really deletes every summary. The app can reach neither table, only the functions below.
create table if not exists public.sharers (
  user_id  uuid primary key references auth.users(id) on delete cascade,
  rid      uuid not null unique default gen_random_uuid()
);
create table if not exists public.shares (
  rid      uuid not null references public.sharers(rid) on delete cascade,
  week     date not null check (extract(isodow from week) = 1),          -- its Monday
  band     smallint check (band between 0 and 8),                        -- hardest send in 90 days, two grades a step
  days     smallint not null check (days between 0 and 7),
  advised  smallint not null check (advised between 0 and 7),
  followed smallint not null check (followed between 0 and advised),
  next_n   smallint not null check (next_n between 0 and followed),
  next_ok  smallint not null check (next_ok between 0 and next_n),
  more_n   smallint not null check (more_n between 0 and 7),
  more_ok  smallint not null check (more_ok between 0 and more_n),
  half     smallint check (half between 12 and 48),                      -- finger recovery half-life, hours, to the nearest 6
  primary key (rid, week)
);
alter table public.sharers enable row level security;
alter table public.shares enable row level security;
revoke all on public.sharers, public.shares from anon, authenticated;

-- who runs Send (may open the group results): the oldest account, unless you tick someone else in invites
alter table public.invites add column if not exists owner boolean not null default false;
update public.invites set owner = true where not exists (select 1 from public.invites where owner)
  and lower(trim(email)) = (select lower(email) from auth.users where email is not null order by created_at limit 1);
create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.users u join public.invites i on lower(trim(i.email)) = lower(u.email)
    where u.id = auth.uid() and u.email_confirmed_at is not null and i.owner);
$$;

create or replace function public.share_state() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('on', exists (select 1 from public.sharers where user_id = auth.uid()), 'owner', public.is_owner());
$$;
-- on: start sharing; off: stop, and delete everything shared
create or replace function public.share_set(p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.my_invite() = 'no' then raise exception 'Not invited'; end if;
  if p_on then insert into public.sharers (user_id) values (auth.uid()) on conflict do nothing;
  else delete from public.sharers where user_id = auth.uid(); end if;
end $$;
-- one week's numbers; anything else in p is ignored. Returns false when sharing is off.
create or replace function public.share_week(p jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid;
begin
  select rid into me from public.sharers where user_id = auth.uid();
  if me is null or public.my_invite() = 'no' then return false; end if;
  if (p->>'week')::date not between current_date - 28 and current_date then raise exception 'Week out of range'; end if;
  insert into public.shares (rid, week, band, days, advised, followed, next_n, next_ok, more_n, more_ok, half)
  values (me, (p->>'week')::date, (p->>'band')::smallint, (p->>'days')::smallint, (p->>'advised')::smallint, (p->>'followed')::smallint,
    (p->>'next_n')::smallint, (p->>'next_ok')::smallint, (p->>'more_n')::smallint, (p->>'more_ok')::smallint, (p->>'half')::smallint)
  on conflict (rid, week) do update set band = excluded.band, days = excluded.days, advised = excluded.advised, followed = excluded.followed,
    next_n = excluded.next_n, next_ok = excluded.next_ok, more_n = excluded.more_n, more_ok = excluded.more_ok, half = excluded.half;
  return true;
end $$;
-- Group results for the owner, from the last 12 weeks. Every number needs 10 people behind it; a grade row needs 5.
create or replace function public.group_results() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare n int; res jsonb;
begin
  if not public.is_owner() then return null; end if;
  select count(distinct rid) into n from public.shares where week > current_date - 91;
  if n < 10 then return jsonb_build_object('n', n, 'need', 10); end if;
  with s as (select * from public.shares where week > current_date - 91),
  one as (select rid, avg(days) as days, (array_agg(band order by week desc) filter (where band is not null))[1] as band,
      (array_agg(half order by week desc) filter (where half is not null))[1] as half,
      sum(followed)::numeric / nullif(sum(advised), 0) as followed, sum(next_ok)::numeric / nullif(sum(next_n), 0) as okf, sum(more_ok)::numeric / nullif(sum(more_n), 0) as okm
    from s group by rid),
  g as (select band, count(*) as n, avg(days) as days from one where band is not null group by band having count(*) >= 5)
  select jsonb_build_object('n', n, 'need', 10, 'days', round(avg(days), 2),
    'followed', case when count(followed) >= 10 then round(avg(followed), 3) end,
    'ok_followed', case when count(okf) >= 10 then round(avg(okf), 3) end,
    'ok_more', case when count(okm) >= 10 then round(avg(okm), 3) end,
    'half', case when count(half) >= 10 then percentile_cont(.5) within group (order by half) end,
    'bands', (select coalesce(jsonb_agg(jsonb_build_object('band', g.band, 'n', g.n, 'days', round(g.days, 2)) order by g.band), '[]'::jsonb) from g)) into res from one;
  return res;
end $$;

-- deletes the signed-in person's account, every entry (they go with the account) and their invitation
create or replace function public.delete_me() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  delete from public.invites i using auth.users u where u.id = auth.uid() and lower(trim(i.email)) = lower(u.email);
  delete from auth.users where id = auth.uid();
end $$;

revoke all on function public.my_invite(), public.join_send(text), public.delete_me(), public.is_owner(), public.share_state(), public.share_set(boolean), public.share_week(jsonb), public.group_results() from public, anon;
grant execute on function public.my_invite(), public.join_send(text), public.delete_me(), public.is_owner(), public.share_state(), public.share_set(boolean), public.share_week(jsonb), public.group_results() to authenticated;

-- nobody reaches the invite list through the app, only you in the dashboard
revoke all on public.invites from anon, authenticated;

drop policy if exists "own rows" on public.entries;
create policy "own rows" on public.entries
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id and (select public.my_invite()) <> 'no');

-- Signed-in users may use the table through the API (rows still limited by the policy above).
revoke all on public.entries from anon;
grant select, insert, update, delete on public.entries to authenticated;

-- shown as the result: the link to share, and who can open the group results (should be only you)
select 'https://send-iota-six.vercel.app/#join=' || code as your_invite_link,
  (select string_agg(email, ', ') from public.invites where owner) as only_these_can_open_group_results from public.invite_link;
