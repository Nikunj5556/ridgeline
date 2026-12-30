-- Run in a fresh Supabase project. Keep Confirm Email enabled.
begin;
create table if not exists public.rl_profiles(
 rider uuid primary key references auth.users(id) on delete cascade,
 revision int not null default 1, data jsonb not null, updated timestamptz default now(),
 check(jsonb_typeof(data)='object' and octet_length(data::text)<1500000)
);
create table if not exists public.rl_accounts(
 rider uuid primary key references auth.users(id) on delete cascade,
 credits int not null default 1000 check(credits>=0), wins int not null default 0
);
create table if not exists public.rl_rooms(
 code text primary key, host uuid not null, track int not null, distance int not null,
 relay boolean not null, stake int not null check(stake in(0,25,100,250)),
 state text not null default 'lobby', starts timestamptz, expires timestamptz not null,
 winner uuid, leg int default 1, pot int default 0
);
create table if not exists public.rl_riders(
 room text references public.rl_rooms(code) on delete cascade, rider uuid not null, seat int not null,
 name text not null, active boolean not null default true, z real default 0,x real default 0,
 v real default 0, boost real default 100, hits int default 0, tick timestamptz default now(),
 primary key(room,rider), unique(room,seat)
);
create unique index if not exists rl_one_active on public.rl_riders(rider) where active;
create table if not exists public.rl_ledger(
 id bigint generated always as identity primary key,rider uuid not null, room text not null,
 delta int not null,kind text not null,at_time timestamptz default now(),unique(rider,room,kind)
);
alter table public.rl_profiles enable row level security;
alter table public.rl_accounts enable row level security;
alter table public.rl_rooms enable row level security;
alter table public.rl_riders enable row level security;
alter table public.rl_ledger enable row level security;
revoke all on public.rl_profiles,public.rl_accounts,public.rl_rooms,public.rl_riders,public.rl_ledger from public,anon,authenticated;
grant select,insert,update on public.rl_profiles to service_role;
grant select on public.rl_rooms,public.rl_riders to authenticated;
create or replace function public.rl_member(c text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.rl_riders where room=c and rider=auth.uid())
$$;
revoke all on function public.rl_member(text) from public,anon;
grant execute on function public.rl_member(text) to authenticated;
drop policy if exists rl_watch on public.rl_rooms;
create policy rl_watch on public.rl_rooms for select to authenticated using(public.rl_member(code));
drop policy if exists rl_watch on public.rl_riders;
create policy rl_watch on public.rl_riders for select to authenticated using(public.rl_member(room));
do $$ begin
 if not exists(select from pg_publication where pubname='supabase_realtime') then create publication supabase_realtime; end if;
 if not exists(select from pg_publication_tables where pubname='supabase_realtime' and tablename='rl_riders' and schemaname='public') then alter publication supabase_realtime add table public.rl_riders; end if;
 if not exists(select from pg_publication_tables where pubname='supabase_realtime' and tablename='rl_rooms' and schemaname='public') then alter publication supabase_realtime add table public.rl_rooms; end if;
end $$;
-- One transaction per command. Never accept client distance, elapsed time, balance or winner.
create or replace function public.rl_play(cmd text, args jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare
 u uuid:=auth.uid(); c text:=upper(trim(args->>'code')); tm timestamptz;
 r rl_rooms%rowtype; p rl_riders%rowtype; n int; fee int; tr int; isrelay boolean;
 dt real; steer int; pedal boolean; brake boolean; turbo boolean; oldz real; obstacle int;
 dest real; crosswind real; bend real; a jsonb; result jsonb;
begin
 if u is null or not exists(select 1 from auth.users where id=u and email_confirmed_at is not null and email is not null) then raise exception 'Verify your email first'; end if;
 insert into rl_accounts(rider) values(u) on conflict do nothing;
 if cmd='account' then select room into c from rl_riders where rider=u and active;cmd:='read';end if;
 if cmd='create' then
  fee:=coalesce((args->>'stake')::int,0); tr:=(args->>'track')::int; isrelay:=coalesce((args->>'relay')::boolean,false);
  if tr not in(0,1,3,7,10,12,15) or tr is null or (isrelay and fee<>0) then raise exception 'Invalid course or relay stake';end if;
  c:=upper(substr(replace(gen_random_uuid()::text,'-',''),1,8));
  insert into rl_rooms(code,host,track,distance,stake,relay,expires) values(c,u,tr,(array[8,6,10,7,5,12,9,8,11,2,10,25,7,9,6,5])[tr+1]*1000,fee,isrelay,now()+interval '10 min');
  cmd:='join';args:=args||jsonb_build_object('stake',fee);
 end if;
 if c is null and cmd='read' then return jsonb_build_object('account',(select to_jsonb(b) from rl_accounts b where rider=u));end if;
 select * into r from rl_rooms where code=c for update;
 if not found then raise exception 'Room not found';end if;
 tm:=clock_timestamp();
 select * into p from rl_riders where room=c and rider=u;
 if cmd not in ('join','preview') and p.rider is null then raise exception 'Join this room first'; end if;
 select count(*) into n from rl_riders where room=c;
 if cmd='preview' then
  if r.state<>'lobby' or r.expires<=tm then raise exception 'Room closed';end if;
  return jsonb_build_object('room',to_jsonb(r),'count',n);
 end if;
 if cmd='join' then
  if r.state<>'lobby' or n>=8 or r.expires<=tm or r.stake is distinct from (args->>'stake')::int then raise exception 'Room unavailable or entry fee changed';end if;
  update rl_accounts set credits=credits-r.stake where rider=u and credits>=r.stake;
  if not found then raise exception 'Insufficient race credits';end if;
  insert into rl_riders(room,rider,seat,name) values(c,u,n+1,'Rider '||(n+1));
  insert into rl_ledger(rider,room,delta,kind) values(u,c,-r.stake,'entry');
  update rl_rooms set pot=pot+stake where code=c;
 elsif r.state in ('lobby','running') and (tm>=r.expires or (cmd='leave' and r.state='lobby')) then
  update rl_rooms set state='cancelled' where code=c;
  update rl_accounts b set credits=credits+r.stake from rl_riders f where f.room=c and f.rider=b.rider;
  insert into rl_ledger(rider,room,delta,kind) select rider,c,r.stake,'refund' from rl_riders where room=c;
  update rl_riders set active=false where room=c;
 elsif cmd='start' then
  if r.host<>u or r.state<>'lobby' or n<2 then raise exception 'Host needs at least two riders';end if;
  update rl_rooms set state='running',starts=tm+interval '5 seconds',expires=tm+interval '35 minutes' where code=c;
  update rl_riders set tick=tm+interval '5 seconds' where room=c;
 elsif cmd='drive' and r.state='running' and tm>=r.starts and p.active and (not r.relay or p.seat=r.leg) then
  dt:=least(.8,extract(epoch from tm-p.tick));
  if dt>=.08 then
   steer:=greatest(-1,least(1,coalesce((args->>'steer')::int,0)));
   pedal:=coalesce((args->>'pedal')::boolean,false);brake:=coalesce((args->>'brake')::boolean,false);
   turbo:=coalesce((args->>'turbo')::boolean,false) and p.boost>=dt*22 and not brake;
   p.boost:=least(100,p.boost+dt*case when turbo then -22 else 5 end);
   oldz:=p.z;crosswind:=sin(oldz*.037)*case when r.track in (10,12) then .72 else .24 end;
   bend:=sin(oldz*.021+r.track)*.0014*p.v*p.v;
   p.v:=greatest(0,least(37,p.v+dt*(.7+case when pedal then 4.8 else 0 end+case when turbo then 10 else 0 end-case when brake then 13 else 0 end-.009*p.v*p.v)));
   p.x:=p.x+dt*(steer*4.7+crosswind+bend)*least(1,p.v/3);
   p.z:=p.z+dt*p.v;
   obstacle:=(floor(oldz/90)+1)::int*90;
   if abs(p.x)>3.1 or (p.z>=obstacle and abs(p.x-case when obstacle%180=0 then 0.65 else -0.65 end)<1.13) then
    p.x:=0;p.v:=2;p.hits:=p.hits+1;p.z:=case when p.z>=obstacle then obstacle else oldz end;

   end if;
   dest:=case when r.relay then r.distance*r.leg::real/n else r.distance end;
   update rl_riders set x=p.x,z=least(dest,p.z),v=p.v,boost=p.boost,hits=p.hits,tick=tm where rider=u and room=c;
   if p.z>=dest then
    if r.relay and r.leg<n then
     update rl_rooms set leg=leg+1 where code=c;
     update rl_riders set z=dest,tick=tm where room=c and seat=r.leg+1;
    else
     update rl_rooms set state='finished',winner=u where code=c;
     update rl_riders set active=false where room=c;
     update rl_accounts set credits=credits+r.pot,wins=wins+1 where rider=u;
     insert into rl_ledger(rider,room,delta,kind) values(u,c,r.pot,'prize');
    end if;
   end if;
  end if;
 end if;
 select to_jsonb(b) into a from rl_accounts b where rider=u;
 select jsonb_build_object('account',a,'room',to_jsonb(b),'now',clock_timestamp(),'players',(select jsonb_agg(to_jsonb(f) order by seat) from rl_riders f where room=c)) into result from rl_rooms b where code=c;
 return result;
end $$;
revoke all on function public.rl_play(text,jsonb) from public,anon;
grant execute on function public.rl_play(text,jsonb) to authenticated;
commit;
