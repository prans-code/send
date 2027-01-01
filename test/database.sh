#!/usr/bin/env bash
# supabase/schema.sql against a throwaway Postgres 16 on this computer: who can read, write and call what. Never touches Supabase.
# Run: bash test/database.sh   (Debian or Ubuntu with postgresql-16 installed)
set -e; cd "$(dirname "$0")/.."; B=/usr/lib/postgresql/16/bin; D=$(mktemp -d); BAD=0
as_pg(){ if [ "$(id -u)" = 0 ]; then su postgres -s /bin/bash -c "$1"; else bash -c "$1"; fi; }
[ "$(id -u)" != 0 ] || chown postgres "$D"; trap 'as_pg "$B/pg_ctl -D $D -m immediate stop >/dev/null 2>&1"; rm -rf "$D"' EXIT
as_pg "$B/initdb -D $D -A trust -U postgres >/dev/null; $B/pg_ctl -D $D -o '-p 5499 -k /tmp' -l $D/log -w start >/dev/null"
export PGOPTIONS="-c client_min_messages=warning"; P="psql -h /tmp -p 5499 -U postgres -v ON_ERROR_STOP=1 -qAt"
$P <<'S'
create role anon; create role authenticated; create schema auth; grant usage on schema auth to anon,authenticated;
create table auth.users(id uuid primary key, email text, email_confirmed_at timestamptz, created_at timestamptz default clock_timestamp());
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid',true),'')::uuid $$;
alter default privileges in schema public grant all on tables to anon,authenticated; alter default privileges in schema public grant execute on functions to anon,authenticated;
create schema net; create table net.sent(url text,body jsonb); create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 2000) returns bigint language sql as $$ insert into net.sent values(url,body); select count(*) from net.sent $$; create table net._http_response(id bigint,status_code int,content_type text,headers jsonb,content text,timed_out bool,error_msg text,created timestamptz default now());
insert into auth.users(id,email,email_confirmed_at) values('00000000-0000-0000-0000-00000000000a','Owner@x.com',now());
S
$P -f supabase/schema.sql >/dev/null; $P -f supabase/schema.sql >/dev/null
$P <<'S'
insert into auth.users(id,email,email_confirmed_at) values('00000000-0000-0000-0000-00000000000b','Friend@x.com',now()),('00000000-0000-0000-0000-00000000000c','stranger@x.com',now()),('00000000-0000-0000-0000-00000000000d','late@x.com',null);
insert into invites(email) values(' friend@x.com'),('late@x.com');
S
$P -f supabase/schema.sql >/dev/null
as(){ echo "set role $1; set request.uid='$2'; $3" | psql -h /tmp -p 5499 -U postgres -qAt 2>&1 | tr '\n' ' '; }
A=00000000-0000-0000-0000-00000000000a; F=00000000-0000-0000-0000-00000000000b; S=00000000-0000-0000-0000-00000000000c; L=00000000-0000-0000-0000-00000000000d
t(){ if [[ "$3" == $2 ]]; then echo "ok   $1"; else echo "FAIL $1: $3"; BAD=$((BAD+1)); fi; }
t "owner has ai" "ai " "$(as authenticated $A 'select my_invite()')"; t "friend no ai" "yes " "$(as authenticated $F 'select my_invite()')"; t "stranger no" "no " "$(as authenticated $S 'select my_invite()')"; t "unconfirmed email no" "no " "$(as authenticated $L 'select my_invite()')"
INS="insert into entries(id,kind,upd) values"
t "owner writes" "" "$(as authenticated $A "$INS('me:$A','me',1)")"; t "friend writes own me" "" "$(as authenticated $F "$INS('me:$F','me',1),('x:$F','climb',1)")"
t "stranger can't write" "*row-level security*" "$(as authenticated $S "$INS('s','me',1)")"
t "friend sees 2" "2 " "$(as authenticated $F 'select count(*) from entries')"; t "stranger sees 0" "0 " "$(as authenticated $S 'select count(*) from entries')"
t "friend can't change owner row" "0 " "$(as authenticated $F "with u as (update entries set upd=9 where id='me:$A' returning 1) select count(*) from u")"
t "friend can't delete owner row" "0 " "$(as authenticated $F "with u as (delete from entries where id='me:$A' returning 1) select count(*) from u")"
t "friend can't overwrite via upsert" "*row-level security*" "$(as authenticated $F "$INS('me:$A','me',9) on conflict(id) do update set upd=9")"
t "friend can't write as owner" "*row-level security*" "$(as authenticated $F "insert into entries(id,user_id,kind,upd) values('z','$A','me',1)")"
t "invites closed" "*permission denied*" "$(as authenticated $F 'select * from invites')"; t "can't invite self" "*permission denied*" "$(as authenticated $S "insert into invites values('stranger@x.com',true)")"
t "even empty-the-table rights are gone" "f" "$($P -c "select has_table_privilege('authenticated','entries','truncate')")"
t "anon closed" "*permission denied*" "$(as anon '' 'select * from entries')"; t "anon no delete_me" "*permission denied*" "$(as anon '' 'select delete_me()')"
t "OLD FAULT shown: shared id refused" "*row-level security*" "$(as authenticated $A "$INS('me','me',1)"; as authenticated $F "$INS('me','me',2) on conflict(id) do update set upd=2")"
C=$($P -c 'select code from invite_link'); t "code is 32 long" "32" "${#C}"; t "one link after re-runs" "1" "$($P -c 'select count(*) from invite_link')"
t "link hidden from the app" "*permission denied*" "$(as authenticated $F 'select * from invite_link')"; t "signed-out can't join" "*permission denied*" "$(as anon '' "select join_send('$C')")"
t "wrong code adds nobody" "no " "$(as authenticated $S "select join_send('nope')")"; t "null code" "no " "$(as authenticated $S "select join_send(null)")"
t "unconfirmed can't join" "no " "$(as authenticated $L "select join_send('$C')")"; t "owner keeps ai" "ai " "$(as authenticated $A "select join_send('$C')")"
N=00000000-0000-0000-0000-00000000000e; $P -c "insert into auth.users(id,email,email_confirmed_at) values('$N','New@x.com',now())"
t "right code joins, no ai" "yes " "$(as authenticated $N "select join_send('$C')")"; $P -c 'update invite_link set code = default'
t "old code dead after change" "no " "$(as authenticated $S "select join_send('$C')")"; t "short code refused" "*check constraint*" "$($P -c "update invite_link set code='abc'" 2>&1)"
$P -c "delete from auth.users where id='$N'; delete from invites where email='new@x.com'"
W=$($P -c "select date_trunc('week',current_date)::date-7"); J="{\"week\":\"$W\",\"band\":2,\"days\":3,\"advised\":5,\"followed\":4,\"next_n\":3,\"next_ok\":3,\"more_n\":1,\"more_ok\":0,\"half\":24,\"email\":\"x\"}"
t "owner found" '{"on": false} ' "$(as authenticated $A 'select share_state()')"; t "friend not owner" '{"on": false} ' "$(as authenticated $F 'select share_state()')"
t "nothing kept while off" "f " "$(as authenticated $F "select share_week('$J')")"; as authenticated $F 'select share_set(true)' >/dev/null
t "kept when on" "t " "$(as authenticated $F "select share_week('$J')")"; t "same week twice is one row" "t  1" "$(as authenticated $F "select share_week('$J')") $($P -c 'select count(*) from shares')"
as authenticated $F "select share_week('$J'::jsonb||'{\"days\":1}')" >/dev/null; t "a second phone can't overwrite the week" "3" "$($P -c 'select days from shares')"
t "impossible numbers refused" "*check constraint*" "$(as authenticated $F "select share_week('$J'::jsonb||'{\"days\":9}')")"; t "old week refused" "*out of range*" "$(as authenticated $F "select share_week('$J'::jsonb||'{\"week\":\"2020-01-06\"}')")"
t "tables closed" "*permission denied*" "$(as authenticated $A 'select * from shares')"; t "links closed" "*permission denied*" "$(as authenticated $A 'select * from sharers')"
t "stranger can't share" "*Not invited*" "$(as authenticated $S 'select share_set(true)')"; t "signed-out closed" "*permission denied*" "$(as anon '' 'select group_results()')"
t "friend sees no results" " " "$(as authenticated $F 'select group_results() is null' | tr -d t)"; t "below 10: count only" '{"n": 1, "need": 10} ' "$(as authenticated $A 'select group_results()')"
$P -c "insert into auth.users(id,email,email_confirmed_at) select gen_random_uuid(),'g'||i||'@x.com',now() from generate_series(1,9) i; insert into sharers(user_id) select id from auth.users where email like 'g_@x.com'; insert into shares select rid,'$W',5,4,4,2,2,1,0,0,null from sharers s join auth.users u on u.id=s.user_id where u.email like 'g_@x.com'"
as authenticated $F 'select share_set(true)' >/dev/null
for ro in anon authenticated; do for tb in shares sharers invites invite_link; do t "$ro has no right on $tb" "f" "$($P -c "select has_table_privilege('$ro','public.$tb','select,insert,update,delete') or has_any_column_privilege('$ro','public.$tb','select,insert,update')")"; done; done
t "row rules on, no policy lets anyone in" "0|2" "$($P -c "select (select count(*) from pg_policies where tablename in ('shares','sharers'))||'|'||(select count(*) from pg_class where relname in ('shares','sharers') and relrowsecurity)")"
t "with 10 sharing, a friend who shares still gets nothing" "null " "$(as authenticated $F "select coalesce(group_results()::text,'null')")"; t "stranger gets nothing" "null " "$(as authenticated $S "select coalesce(group_results()::text,'null')")"
t "friend can't make self owner" "*permission denied*" "$(as authenticated $F "update invites set owner=true")"; t "friend's state shows only own switch" '{"on": true} ' "$(as authenticated $F 'select share_state()')"
t "exactly one owner" "Owner@x.com" "$($P -c "select string_agg(email,',') from invites where owner" | sed 's/^owner/Owner/')"
t "functions a signed-in person can call" "bug_list,delete_me,group_results,is_owner,join_send,my_invite,nudge_key,nudge_off,nudge_set,nudge_setup,report_bug,share_set,share_state,share_week" "$($P -c "select string_agg(proname,',' order by proname) from pg_proc p where pronamespace='public'::regnamespace and has_function_privilege('authenticated',p.oid,'execute')")"
t "functions a signed-out person can call" "report_bug" "$($P -c "select string_agg(proname,',') from pg_proc p where pronamespace='public'::regnamespace and has_function_privilege('anon',p.oid,'execute')")"
t "10 people: results, thin ones hidden" '{"n": 10, "days": 3.90, "half": null, "need": 10, "bands": \[{"n": 9, "band": 5, "days": 4.00}\], "ok_more": null, "followed": 0.530, "ok_followed": 0.550} ' "$(as authenticated $A 'select group_results()')"
as authenticated $F 'select share_set(false)' >/dev/null; t "off deletes it" "9|9" "$($P -c "select (select count(*) from shares)||'|'||(select count(*) from sharers)")"
$P -c "delete from auth.users where email like 'g_@x.com'"; t "account gone, shares gone" "0" "$($P -c 'select count(*) from shares')"
as authenticated $F "select share_set(true)" >/dev/null; $P -c "delete from invites where email like '%friend%'"; as authenticated $F "select share_set(false)" >/dev/null
t "someone no longer invited can still stop sharing" "0" "$($P -c 'select count(*) from sharers')"; $P -c "insert into invites(email) values(' friend@x.com')"
as authenticated $F "select share_set(true)" >/dev/null; as authenticated $F "select share_week('$J')" >/dev/null
R='{"what":"boom","place":"app.js:1","screen":"Home","phone":"iPhone","app":"x","email":"leak@x.com"}'
t "signed-out can report" "t " "$(as anon '' "select report_bug('$R')")"; t "friend can report" "t " "$(as authenticated $F "select report_bug('$R')")"; t "empty report refused" "f " "$(as anon '' "select report_bug('{}')")"
t "only the five texts are kept" "at,app,id,phone,place,screen,what" "$($P -c "select string_agg(attname,',' order by attname<>'at',attname) from pg_attribute where attrelid='bugs'::regclass and attnum>0")"
t "owner sees one line, twice" '*"n": 2*' "$(as authenticated $A 'select bug_list()')"; t "friend sees no reports" "none " "$(as authenticated $F "select coalesce(bug_list()::text,'none')")"; t "signed-out sees no reports" "*permission denied*" "$(as anon '' 'select bug_list()')"
$P -c "insert into bugs(what,at) values('old',now()-interval '91 days')"; $P -c "insert into bugs(what) select 'flood' from generate_series(1,98)"; t "stops at 100 a day" "f " "$(as anon '' "select report_bug('$R')")"; t "old ones go" "0" "$($P -c "select count(*) from bugs where what='old'")"; $P -c "delete from bugs"
as anon '' "select report_bug(jsonb_build_object('what',repeat('x',9999),'place',repeat('y',9999)))" >/dev/null; t "long texts cut" "200|600" "$($P -c "select length(what)||'|'||length(place) from bugs")"
PUB=$(printf 'B%.0s' {1..87}); PRV=$(printf 'k%.0s' {1..43}); E1=https://web.push.apple.com/one; E2=https://web.push.apple.com/two
H=$($P -c "select extract(hour from now() at time zone 'Asia/Dhaka')::int"); TD=$($P -c "select (now() at time zone 'Asia/Dhaka')::date"); $P -c "alter table nudges drop constraint nudges_hour_check"   # the test can run at night
t "no key at first" "none " "$(as authenticated $F "select coalesce(nudge_key(),'none')")"; t "friend can't make the key" "f " "$(as authenticated $F "select nudge_setup('$PUB','$PRV')")"
t "nothing runs without a key" "0" "$($P -c 'select nudge_run()')"; t "owner makes the key" "t " "$(as authenticated $A "select nudge_setup('$PUB','$PRV')")"
as authenticated $A "select nudge_setup('$(printf 'C%.0s' {1..87})','$PRV')" >/dev/null; t "a second key changes nothing" "$PUB " "$(as authenticated $F 'select nudge_key()')"
t "stranger can't subscribe" "*Not invited*" "$(as authenticated $S "select nudge_set('$E1',$H,'Asia/Dhaka',array['$TD']::date[])")"; t "bad zone refused" "*time zone*" "$(as authenticated $F "select nudge_set('$E1',$H,'Moon/Base',array['$TD']::date[])")"; t "8 days refused" "*check constraint*" "$(as authenticated $F "select nudge_set('$E1',$H,'Asia/Dhaka',array(select '$TD'::date+i from generate_series(0,7) i))")"
t "friend subscribes" " " "$(as authenticated $F "select nudge_set('$E1',$H,'Asia/Dhaka',array['$TD']::date[])")"; as authenticated $A "select nudge_set('$E2',$H,'Asia/Dhaka',array['$TD'::date+1])" >/dev/null
t "only the phone that is due" "1" "$($P -c 'select nudge_run()')"; t "right address and keys" "https://send-iota-six.vercel.app/api/nudge|\[\"$E1\"\]|$PRV" "$($P -c "select url||'|'||(body->>'to')||'|'||(body->>'priv') from net.sent")"
t "never twice a day" "0" "$($P -c 'select nudge_run()')"; as authenticated $F "select nudge_set('$E1',$H,'Asia/Dhaka',array['$TD']::date[])" >/dev/null; t "not even after a plan change" "0" "$($P -c 'select nudge_run()')"
ans(){ $P -c "delete from net._http_response; insert into net._http_response(id,status_code,content) select req,$1,$2 from nudges where endpoint='$E1'"; }
ans 200 "'{\"sent\":1,\"failed\":0,\"again\":[]}'"; t "arrived: not sent again" "0" "$($P -c 'select nudge_run()')"
ans 200 "'{\"sent\":0,\"failed\":1,\"again\":[\"$E1\"]}'"; t "phone's service was down: tried again" "1" "$($P -c 'select nudge_run()')"; t "and then waits for the new answer" "0" "$($P -c 'select nudge_run()')"
ans 500 null; t "our server failed: tried again" "1" "$($P -c 'select nudge_run()')"; ans null null; t "no answer: tried again" "1" "$($P -c 'select nudge_run()')"
$P -c "alter table net._http_response rename to gone; update nudges set sent=null"; t "answers unreadable: reminders still go" "1" "$($P -c 'select nudge_run()' 2>/dev/null)"; $P -c "alter table net.gone rename to _http_response"
$P -c "update nudges set sent=null, hour=($H+1)%24"; t "not at another hour" "0" "$($P -c 'select nudge_run()')"
as authenticated $A "select nudge_off('$E1')" >/dev/null; t "can't switch off someone else" "2" "$($P -c 'select count(*) from nudges')"; as authenticated $F "select nudge_off('$E1')" >/dev/null; t "off removes it" "1" "$($P -c 'select count(*) from nudges')"
$P -c "insert into nudges(endpoint,user_id,hour,tz,days) values('https://a/old','$F',9,'UTC',array[current_date-61]),('https://a/new','$F',9,'UTC',array[current_date-59])"; $P -c 'select nudge_run()' >/dev/null
t "phones silent for 60 days are forgotten" "https://a/new" "$($P -c "select endpoint from nudges where endpoint like 'https://a/%'")"; $P -c "delete from nudges where endpoint like 'https://a/%'"
for i in 1 2 3 4 5 6 7; do as authenticated $F "select nudge_set('https://web.push.apple.com/f$i',$H,'Asia/Dhaka',array['$TD'::date+$i])" >/dev/null; done; t "five phones at most, newest kept" "5|1" "$($P -c "select count(*)||'|'||count(*) filter (where endpoint like '%f7') from nudges where user_id='$F'")"
for ro in anon authenticated; do for tb in bugs nudges push_key; do t "$ro has no right on $tb" "f" "$($P -c "select has_table_privilege('$ro','public.$tb','select,insert,update,delete')")"; done; done; t "app can't run the clock" "*permission denied*" "$(as authenticated $A 'select nudge_run()')"
as authenticated $F 'select delete_me()' >/dev/null; t "friend gone, others stay" "0|0|2|3" "$($P -c "select (select count(*) from entries where user_id='$F')||'|'||(select count(*) from invites where email like '%friend%')||'|'||(select count(*) from entries)||'|'||(select count(*) from auth.users)")"
t "delete_me takes reminders too" "0" "$($P -c "select count(*) from nudges where user_id='$F'")"; t "delete_me takes shares too" "0" "$($P -c 'select count(*) from shares')"
[ $BAD = 0 ] && echo "all passed" || { echo "$BAD FAILED"; exit 1; }
