-- Krok 1 (aditivní, stará aplikace dál funguje):
-- sazby v databázi, odměna uložená u záznamu, hry, uzávěrky měsíců,
-- hashované PINy, relace a serverové funkce (RPC), přes které jde veškerý přístup.

create extension if not exists pgcrypto with schema extensions;

-- ---------- Struktura ----------
alter table public.users add column if not exists pin_hash text;
alter table public.users alter column pin drop not null;
alter table public.users add column if not exists is_admin boolean not null default false;
alter table public.users add column if not exists failed_attempts int not null default 0;
alter table public.users add column if not exists locked_until timestamptz;

update public.users set pin_hash = extensions.crypt(pin, extensions.gen_salt('bf'))
  where pin_hash is null and pin is not null;
update public.users set is_admin = true where name = 'Milan';

alter table public.earnings alter column hours type numeric using hours::numeric;
alter table public.earnings add column if not exists value numeric;
alter table public.earnings add column if not exists game text;

create table if not exists public.reward_types (
  key text primary key,
  label text not null,
  kind text not null check (kind in ('fixed', 'hourly', 'custom')),
  rate numeric not null default 0,
  has_payment boolean not null default false,
  has_game boolean not null default false,
  color text not null default '#888888',
  active boolean not null default true,
  sort int not null default 100
);

insert into public.reward_types (key, label, kind, rate, has_payment, has_game, color, sort) values
  ('hra',        'Hra',            'fixed',  600, true,  true,  '#ef4444', 10),
  ('lastminute', 'Last minute',    'fixed',  700, true,  true,  '#f59e0b', 20),
  ('noshow',     'No-show',        'fixed',  200, false, true,  '#a855f7', 30),
  ('uklid',      'Úklid / pláště', 'hourly',  50, false, false, '#3b82f6', 40),
  ('jine',       'Jiné',           'custom',   0, false, false, '#14b8a6', 90)
on conflict (key) do nothing;

create table if not exists public.games (
  key text primary key,
  label text not null,
  active boolean not null default true,
  sort int not null default 100
);
insert into public.games (key, label, sort) values
  ('reznik', 'Řezník', 10),
  ('reactor', 'Reactor', 20)
on conflict (key) do nothing;

create table if not exists public.month_closings (
  user_name text not null,
  month date not null,
  closed_at timestamptz not null default now(),
  closed_by text,
  primary key (user_name, month)
);

create table if not exists public.sessions (
  token uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days'
);

-- Odměna za staré záznamy podle dosavadních sazeb (aby budoucí změna sazby nic nepřepsala)
update public.earnings set value = case
    when type = 'vyplata' then 0
    when type = 'uklid' then coalesce(hours, 0) * 50
    when type = 'jine' then coalesce(amount, 0)
    when type = 'hra' then 600
    when type = 'lastminute' then 700
    when type = 'noshow' then 200
    when type = 'bonus' then 1000
    else 0 end
  where value is null;

-- Nové tabulky: bez přímého přístupu z webu, jen přes funkce níže
alter table public.reward_types enable row level security;
alter table public.games enable row level security;
alter table public.month_closings enable row level security;
alter table public.sessions enable row level security;

-- ---------- Pomocné funkce (neveřejné) ----------
create or replace function public._auth(p_token uuid)
returns public.users language plpgsql security definer set search_path = public as $$
declare u public.users;
begin
  select users.* into u from sessions join users on users.id = sessions.user_id
   where sessions.token = p_token and sessions.expires_at > now() and users.active;
  if not found then raise exception 'NOT_AUTHENTICATED' using errcode = '28000'; end if;
  update sessions set expires_at = now() + interval '30 days' where token = p_token;
  return u;
end $$;

create or replace function public._admin(p_token uuid)
returns public.users language plpgsql security definer set search_path = public as $$
declare u public.users;
begin
  u := _auth(p_token);
  if not u.is_admin then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return u;
end $$;

create or replace function public._month_closed(p_user text, p_at timestamptz)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from month_closings
    where user_name = p_user
      and month = date_trunc('month', p_at at time zone 'Europe/Prague')::date);
$$;

-- ---------- Přihlášení ----------
create or replace function public.api_login(p_name text, p_pin text)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare u public.users; t uuid;
begin
  select * into u from users where lower(name) = lower(trim(p_name));
  if not found then perform pg_sleep(0.5); raise exception 'BAD_LOGIN'; end if;
  if u.locked_until is not null and u.locked_until > now() then raise exception 'LOCKED'; end if;
  if u.pin_hash is null or u.pin_hash <> crypt(p_pin, u.pin_hash) then
    update users set failed_attempts = failed_attempts + 1,
      locked_until = case when failed_attempts + 1 >= 5 then now() + interval '10 minutes' end
      where id = u.id;
    perform pg_sleep(0.5);
    raise exception 'BAD_LOGIN';
  end if;
  if not u.active then raise exception 'INACTIVE'; end if;
  update users set failed_attempts = 0, locked_until = null where id = u.id;
  delete from sessions where expires_at < now();
  insert into sessions (user_id) values (u.id) returning token into t;
  return json_build_object('token', t, 'user',
    json_build_object('id', u.id, 'name', u.name, 'is_admin', u.is_admin));
end $$;

create or replace function public.api_me(p_token uuid)
returns json language plpgsql security definer set search_path = public as $$
declare u public.users;
begin
  u := _auth(p_token);
  return json_build_object('id', u.id, 'name', u.name, 'is_admin', u.is_admin);
end $$;

create or replace function public.api_logout(p_token uuid)
returns void language sql security definer set search_path = public as $$
  delete from sessions where token = p_token;
$$;

create or replace function public.api_change_pin(p_token uuid, p_old text, p_new text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare u public.users;
begin
  u := _auth(p_token);
  if u.pin_hash <> crypt(p_old, u.pin_hash) then raise exception 'BAD_PIN'; end if;
  if p_new !~ '^\d{4,}$' then raise exception 'WEAK_PIN'; end if;
  update users set pin_hash = crypt(p_new, gen_salt('bf')) where id = u.id;
end $$;

-- ---------- Číselníky ----------
create or replace function public.api_settings(p_token uuid)
returns json language plpgsql security definer set search_path = public as $$
begin
  perform _auth(p_token);
  return json_build_object(
    'types', (select coalesce(json_agg(r order by sort, label), '[]') from reward_types r),
    'games', (select coalesce(json_agg(g order by sort, label), '[]') from games g));
end $$;

create or replace function public.api_save_reward_type(p_token uuid, p jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare k text;
begin
  perform _admin(p_token);
  k := coalesce(nullif(p->>'key', ''),
    regexp_replace(translate(lower(p->>'label'), 'áčďéěíňóřšťúůýž', 'acdeeinorstuuyz'), '[^a-z0-9]+', '', 'g'));
  if k in ('vyplata') or coalesce(trim(p->>'label'), '') = '' then raise exception 'INVALID'; end if;
  insert into reward_types (key, label, kind, rate, has_payment, has_game, color, active, sort)
  values (k, trim(p->>'label'), p->>'kind', coalesce((p->>'rate')::numeric, 0),
          coalesce((p->>'has_payment')::boolean, false), coalesce((p->>'has_game')::boolean, false),
          coalesce(p->>'color', '#888888'), coalesce((p->>'active')::boolean, true),
          coalesce((p->>'sort')::int, 100))
  on conflict (key) do update set label = excluded.label, kind = excluded.kind, rate = excluded.rate,
    has_payment = excluded.has_payment, has_game = excluded.has_game, color = excluded.color,
    active = excluded.active, sort = excluded.sort;
end $$;

create or replace function public.api_save_game(p_token uuid, p jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare k text;
begin
  perform _admin(p_token);
  if coalesce(trim(p->>'label'), '') = '' then raise exception 'INVALID'; end if;
  k := coalesce(nullif(p->>'key', ''),
    regexp_replace(translate(lower(p->>'label'), 'áčďéěíňóřšťúůýž', 'acdeeinorstuuyz'), '[^a-z0-9]+', '', 'g'));
  insert into games (key, label, active, sort)
  values (k, trim(p->>'label'), coalesce((p->>'active')::boolean, true), coalesce((p->>'sort')::int, 100))
  on conflict (key) do update set label = excluded.label, active = excluded.active, sort = excluded.sort;
end $$;

-- ---------- Záznamy ----------
create or replace function public.api_records(p_token uuid, p_user text default null)
returns json language plpgsql security definer set search_path = public as $$
declare u public.users; target text;
begin
  u := _auth(p_token);
  target := case when u.is_admin then p_user else u.name end;
  return (select coalesce(json_agg(e order by e.created_at desc), '[]') from (
    select id, user_name, type, hours, payment, amount, value, game, note, created_at
      from earnings
     where not coalesce(deleted, false) and (target is null or user_name = target)) e);
end $$;

create or replace function public.api_add_record(p_token uuid, p jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare u public.users; rt reward_types; v numeric; h numeric; amt numeric; pay text; g text;
begin
  u := _auth(p_token);
  select * into rt from reward_types where key = p->>'type' and active;
  if not found then raise exception 'INVALID_TYPE'; end if;
  h := nullif(p->>'hours', '')::numeric;
  amt := nullif(p->>'amount', '')::numeric;
  pay := case when rt.has_payment then nullif(p->>'payment', '') end;
  g := case when rt.has_game then nullif(p->>'game', '') end;
  if rt.kind = 'hourly' then
    if h is null or h <= 0 then raise exception 'INVALID_HOURS'; end if;
    v := h * rt.rate; amt := v;
  elsif rt.kind = 'custom' then
    if amt is null then raise exception 'INVALID_AMOUNT'; end if;
    v := amt;
  else
    v := rt.rate;
    if pay = 'hotove' and amt is null then raise exception 'INVALID_AMOUNT'; end if;
    amt := case when pay = 'hotove' then amt else 0 end;
  end if;
  insert into earnings (user_name, type, hours, payment, amount, value, game, note, deleted)
  values (u.name, rt.key, case when rt.kind = 'hourly' then h end, pay, amt, v, g,
          nullif(trim(p->>'note'), ''), false);
end $$;

create or replace function public.api_delete_record(p_token uuid, p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare u public.users; e earnings;
begin
  u := _auth(p_token);
  select * into e from earnings where id = p_id and not coalesce(deleted, false);
  if not found then raise exception 'NOT_FOUND'; end if;
  if not u.is_admin and (e.user_name <> u.name or e.type = 'vyplata'
                          or e.created_at < now() - interval '24 hours') then
    raise exception 'FORBIDDEN';
  end if;
  if _month_closed(e.user_name, e.created_at) then raise exception 'MONTH_CLOSED'; end if;
  update earnings set deleted = true where id = p_id;
end $$;

create or replace function public.api_add_payout(p_token uuid, p_user text, p_amount numeric, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform _admin(p_token);
  if p_amount is null or p_amount = 0 then raise exception 'INVALID_AMOUNT'; end if;
  if not exists (select 1 from users where name = p_user) then raise exception 'NOT_FOUND'; end if;
  insert into earnings (user_name, type, amount, value, note, deleted)
  values (p_user, 'vyplata', p_amount, 0, nullif(trim(p_note), ''), false);
end $$;

-- ---------- Uzávěrky ----------
create or replace function public.api_closings(p_token uuid)
returns json language plpgsql security definer set search_path = public as $$
declare u public.users;
begin
  u := _auth(p_token);
  return (select coalesce(json_agg(c), '[]') from month_closings c
          where u.is_admin or c.user_name = u.name);
end $$;

create or replace function public.api_set_month_closed(p_token uuid, p_user text, p_month date, p_closed boolean)
returns void language plpgsql security definer set search_path = public as $$
declare u public.users;
begin
  u := _admin(p_token);
  if p_closed then
    insert into month_closings (user_name, month, closed_by)
    values (p_user, date_trunc('month', p_month)::date, u.name) on conflict do nothing;
  else
    delete from month_closings where user_name = p_user and month = date_trunc('month', p_month)::date;
  end if;
end $$;

-- ---------- Brigádníci (admin) ----------
create or replace function public.api_users(p_token uuid)
returns json language plpgsql security definer set search_path = public as $$
begin
  perform _admin(p_token);
  return (select coalesce(json_agg(x order by x.name), '[]') from (
    select id, name, active, is_admin from users) x);
end $$;

create or replace function public.api_add_user(p_token uuid, p_name text, p_pin text)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  perform _admin(p_token);
  if coalesce(trim(p_name), '') = '' then raise exception 'INVALID'; end if;
  if p_pin !~ '^\d{4,}$' then raise exception 'WEAK_PIN'; end if;
  if exists (select 1 from users where lower(name) = lower(trim(p_name))) then raise exception 'DUPLICATE'; end if;
  insert into users (name, pin_hash, active) values (trim(p_name), crypt(p_pin, gen_salt('bf')), true);
end $$;

create or replace function public.api_update_user(p_token uuid, p_id uuid, p jsonb)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare me public.users;
begin
  me := _admin(p_token);
  if p ? 'pin' then
    if p->>'pin' !~ '^\d{4,}$' then raise exception 'WEAK_PIN'; end if;
    update users set pin_hash = crypt(p->>'pin', gen_salt('bf')),
      failed_attempts = 0, locked_until = null where id = p_id;
  end if;
  if p ? 'active' then
    if p_id = me.id then raise exception 'FORBIDDEN'; end if;
    update users set active = (p->>'active')::boolean where id = p_id;
    if not (p->>'active')::boolean then delete from sessions where user_id = p_id; end if;
  end if;
end $$;

create or replace function public.api_delete_user(p_token uuid, p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me public.users; n text;
begin
  me := _admin(p_token);
  select name into n from users where id = p_id;
  if p_id = me.id or exists (select 1 from earnings where user_name = n and not coalesce(deleted, false)) then
    raise exception 'FORBIDDEN';
  end if;
  delete from users where id = p_id;
end $$;

-- ---------- Oprávnění ----------
revoke execute on function public._auth(uuid), public._admin(uuid), public._month_closed(text, timestamptz)
  from public, anon, authenticated;
