-- Run in your Supabase project: SQL Editor > New query > paste > Run. Safe to run again: it changes no log entries.
-- One table holds every log entry. Row Level Security means each signed-in
-- person can only read and write their own rows, and only invited people can write.
create table if not exists public.entries (
  id       text primary key,       -- the app adds the account to the id, so two people never share one
  user_id  uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind     text not null,          -- climb, hang, train, food, dish, move, me, check, act, hangs, serving, proj, niggle, retest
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
  select jsonb_build_object('on', exists (select 1 from public.sharers where user_id = auth.uid()));
$$;
-- on: start sharing; off: stop, and delete everything shared
create or replace function public.share_set(p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_on and public.my_invite() = 'no' then raise exception 'Not invited'; end if;   -- switching off always works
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
  on conflict (rid, week) do nothing;   -- the first phone to send a week wins; an older copy can't overwrite it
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

-- Problem reports: what broke and on what kind of phone, sent only after a tap on "Send a report". Anyone can send one, also
-- without an account, because sign-in may be the thing that broke. No account is stored with it. At most 100 a day; kept 90 days.
create table if not exists public.bugs (
  id       bigint generated always as identity primary key,
  at       timestamptz not null default now(),
  what     text not null, place text, screen text, phone text, app text
);
alter table public.bugs enable row level security;
revoke all on public.bugs from anon, authenticated;
create or replace function public.report_bug(p jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.bugs where at < now() - interval '90 days';
  if coalesce(p->>'what', '') = '' or (select count(*) from public.bugs where at > now() - interval '1 day') >= 100 then return false; end if;
  insert into public.bugs (what, place, screen, phone, app)
  values (left(p->>'what', 200), left(p->>'place', 600), left(p->>'screen', 30), left(p->>'phone', 100), left(p->>'app', 60));
  return true;
end $$;
-- the same problem from several phones is one line, newest first; only for the owner
create or replace function public.bug_list() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when public.is_owner() then (select coalesce(jsonb_agg(to_jsonb(g) order by g.last desc), '[]'::jsonb) from
    (select what, place, count(*) as n, max(at) as last, (array_agg(distinct screen))[1:5] as screens, (array_agg(distinct phone))[1:5] as phones, (array_agg(app order by at desc))[1] as app
     from public.bugs where at > now() - interval '90 days' group by what, place order by max(at) desc limit 50) g) end;
$$;

-- Climbing-day reminders, only for phones that switch them on. The app can reach neither table, only the functions below.
create table if not exists public.nudges (
  endpoint text primary key check (length(endpoint) <= 1000 and endpoint like 'https://%'),   -- where the phone's notification service listens
  user_id  uuid not null references auth.users(id) on delete cascade,
  hour     smallint not null check (hour between 5 and 22),   -- on the phone's own clock
  tz       text not null,
  days     date[] not null check (cardinality(days) <= 7),    -- the next climbing days; the app sends them again when the plan changes
  sent     date,                                               -- last reminder, so a day never gets two
  req      bigint                                              -- the request that carried it, to see whether it arrived
);
alter table public.nudges add column if not exists req bigint;
create index if not exists nudges_user_idx on public.nudges(user_id);
-- the pair of keys that signs reminders. Made once in the owner's browser on /results, so it is never in the code.
create table if not exists public.push_key (
  one      boolean primary key default true check (one),
  pub      text not null, priv text not null
);
alter table public.nudges enable row level security;
alter table public.push_key enable row level security;
revoke all on public.nudges, public.push_key from anon, authenticated;

create or replace function public.nudge_key() returns text   -- the public half; null until the owner has switched reminders on
language sql stable security definer set search_path = '' as $$ select pub from public.push_key; $$;
create or replace function public.nudge_setup(p_pub text, p_priv text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_owner() then return false; end if;
  if length(p_pub) <> 87 or length(p_priv) <> 43 then raise exception 'Not a key'; end if;
  insert into public.push_key (pub, priv) values (p_pub, p_priv) on conflict do nothing;   -- a second key would silence every phone
  return true;
end $$;
create or replace function public.nudge_set(p_endpoint text, p_hour int, p_tz text, p_days date[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.my_invite() = 'no' then raise exception 'Not invited'; end if;
  perform now() at time zone p_tz;   -- an unknown zone stops here; in the table it would stop everyone's reminders
  insert into public.nudges (endpoint, user_id, hour, tz, days) values (p_endpoint, auth.uid(), p_hour, p_tz, p_days)
  on conflict (endpoint) do update set user_id = excluded.user_id, hour = excluded.hour, tz = excluded.tz, days = excluded.days;
  delete from public.nudges where user_id = auth.uid() and endpoint <> p_endpoint and endpoint not in
    (select endpoint from public.nudges where user_id = auth.uid() and endpoint <> p_endpoint order by days[cardinality(days)] desc nulls last limit 4);   -- five phones are enough
end $$;
create or replace function public.nudge_off(p_endpoint text) returns void
language sql security definer set search_path = '' as $$ delete from public.nudges where endpoint = p_endpoint and user_id = auth.uid(); $$;
-- every quarter of an hour (some time zones are 30 or 45 minutes off): phones where it is the chosen hour on a climbing day.
-- A reminder that did not get through is tried again at the next quarter, within that hour.
create or replace function public.nudge_run() returns int
language plpgsql security definer set search_path = '' as $$
declare k public.push_key; due jsonb; r bigint;
begin
  delete from public.bugs where at < now() - interval '90 days';
  delete from public.nudges where days[cardinality(days)] < current_date - 60;   -- phones that stopped opening Send; opening it puts them back
  select * into k from public.push_key; if k.pub is null then return 0; end if;
  begin
    update public.nudges n set sent = null, req = null from net._http_response a where a.id = n.req and n.sent >= current_date - 1
      and case when a.status_code = 200 then (a.content::jsonb->'again') @> to_jsonb(n.endpoint) else true end;
  exception when others then raise notice 'Could not check the last reminders: %', sqlerrm; end;   -- never stops today's reminders
  with u as (update public.nudges n set req = null, sent = (now() at time zone n.tz)::date
    where extract(hour from now() at time zone n.tz) = n.hour and (now() at time zone n.tz)::date = any (n.days) and n.sent is distinct from (now() at time zone n.tz)::date
    returning n.endpoint)
  select jsonb_agg(endpoint) into due from u;
  if due is null then return 0; end if;
  r := net.http_post(url := 'https://send-iota-six.vercel.app/api/nudge', body := jsonb_build_object('pub', k.pub, 'priv', k.priv, 'to', due), timeout_milliseconds := 30000);
  update public.nudges set req = r where due @> to_jsonb(endpoint);
  return jsonb_array_length(due);
end $$;
-- the clock. If these two add-ons are not available, everything else still works and reminders stay off.
do $$ begin
  create extension if not exists pg_cron;
  create extension if not exists pg_net with schema extensions;
  perform cron.schedule('send-climbing-day', '*/15 * * * *', 'select public.nudge_run()');
  perform cron.schedule('send-clock-log', '0 2 * * *', $q$delete from cron.job_run_details where end_time < now() - interval '7 days'$q$);   -- the clock's own diary never empties itself
exception when others then raise notice 'Reminders are not switched on: %', sqlerrm; end $$;

-- deletes the signed-in person's account, every entry (they go with the account) and their invitation
create or replace function public.delete_me() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  delete from public.invites i using auth.users u where u.id = auth.uid() and lower(trim(i.email)) = lower(u.email);
  delete from auth.users where id = auth.uid();
end $$;

revoke all on function public.my_invite(), public.join_send(text), public.delete_me(), public.is_owner(), public.share_state(), public.share_set(boolean), public.share_week(jsonb), public.group_results(),
  public.report_bug(jsonb), public.bug_list(), public.nudge_key(), public.nudge_setup(text, text), public.nudge_set(text, int, text, date[]), public.nudge_off(text), public.nudge_run() from public, anon, authenticated;
grant execute on function public.my_invite(), public.join_send(text), public.delete_me(), public.is_owner(), public.share_state(), public.share_set(boolean), public.share_week(jsonb), public.group_results(),
  public.report_bug(jsonb), public.bug_list(), public.nudge_key(), public.nudge_setup(text, text), public.nudge_set(text, int, text, date[]), public.nudge_off(text) to authenticated;
grant execute on function public.report_bug(jsonb) to anon;

-- nobody reaches the invite list through the app, only you in the dashboard
revoke all on public.invites from anon, authenticated;

drop policy if exists "own rows" on public.entries;
create policy "own rows" on public.entries
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id and (select public.my_invite()) <> 'no');

-- Signed-in users may use the table through the API (rows still limited by the policy above).
revoke all on public.entries from anon, authenticated;
grant select, insert, update, delete on public.entries to authenticated;

-- shown as the result: the link to share, and who can open the group results (should be only you)
select 'https://send-iota-six.vercel.app/#join=' || code as your_invite_link,
  (select string_agg(email, ', ') from public.invites where owner) as only_these_can_open_group_results from public.invite_link;
