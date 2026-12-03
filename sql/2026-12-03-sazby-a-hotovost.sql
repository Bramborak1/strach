-- Individuální sazby brigádníků + evidence přijaté hotovosti (voucher apod.).
-- Aditivní: nic nemaže, stávající brigádníci mají dál standardní sazby.

-- ---------- Struktura ----------
-- Nástupní sazba: co dostane nově přidaný brigádník, dokud mu ji admin nezmění (null = standardní).
alter table public.reward_types add column if not exists start_rate numeric;

-- Nový druh odměny 'cash' = brigádník přijal hotovost (bez odměny), částka jde do „hotovost u sebe“.
alter table public.reward_types drop constraint if exists reward_types_kind_check;
alter table public.reward_types add constraint reward_types_kind_check
  check (kind in ('fixed', 'hourly', 'custom', 'cash'));

insert into public.reward_types (key, label, kind, rate, has_payment, has_game, color, sort)
values ('prijem', 'Příjem hotovosti', 'cash', 0, false, false, '#22c55e', 80)
on conflict (key) do nothing;

-- Osobní sazba brigádníka pro daný typ (rate null nebo chybějící řádek = standardní sazba).
create table if not exists public.user_rates (
  user_id uuid not null references public.users(id) on delete cascade,
  reward_key text not null references public.reward_types(key) on update cascade,
  rate numeric,
  updated_at timestamptz not null default now(),
  updated_by text,
  primary key (user_id, reward_key)
);
alter table public.user_rates enable row level security;
revoke all on public.user_rates from anon, authenticated;

-- ---------- Pomocné ----------
create or replace function public._rate(p_user uuid, p_key text)
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce(
    (select rate from user_rates where user_id = p_user and reward_key = p_key),
    (select rate from reward_types where key = p_key));
$$;
revoke execute on function public._rate(uuid, text) from public, anon, authenticated;

-- ---------- Číselníky: + osobní sazby přihlášeného ----------
create or replace function public.api_settings(p_token uuid)
returns json language plpgsql security definer set search_path = public as $$
declare u public.users;
begin
  u := _auth(p_token);
  return json_build_object(
    'types', (select coalesce(json_agg(r order by sort, label), '[]') from reward_types r),
    'games', (select coalesce(json_agg(g order by sort, label), '[]') from games g),
    'my_rates', (select coalesce(json_object_agg(reward_key, rate), '{}') from user_rates
                  where user_id = u.id and rate is not null));
end $$;

create or replace function public.api_save_reward_type(p_token uuid, p jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare k text;
begin
  perform _admin(p_token);
  k := coalesce(nullif(p->>'key', ''),
    regexp_replace(translate(lower(p->>'label'), 'áčďéěíňóřšťúůýž', 'acdeeinorstuuyz'), '[^a-z0-9]+', '', 'g'));
  if k in ('vyplata') or coalesce(trim(p->>'label'), '') = '' then raise exception 'INVALID'; end if;
  insert into reward_types (key, label, kind, rate, start_rate, has_payment, has_game, color, active, sort)
  values (k, trim(p->>'label'), p->>'kind',
          case when p->>'kind' in ('custom', 'cash') then 0 else coalesce((p->>'rate')::numeric, 0) end,
          case when p->>'kind' in ('fixed', 'hourly') then nullif(p->>'start_rate', '')::numeric end,
          coalesce((p->>'has_payment')::boolean, false) and p->>'kind' <> 'cash',
          coalesce((p->>'has_game')::boolean, false),
          coalesce(p->>'color', '#888888'), coalesce((p->>'active')::boolean, true),
          coalesce((p->>'sort')::int, 100))
  on conflict (key) do update set label = excluded.label, kind = excluded.kind, rate = excluded.rate,
    start_rate = excluded.start_rate, has_payment = excluded.has_payment, has_game = excluded.has_game,
    color = excluded.color, active = excluded.active, sort = excluded.sort;
end $$;

-- ---------- Záznamy: odměna podle osobní sazby, nový druh 'cash' ----------
create or replace function public.api_add_record(p_token uuid, p jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare u public.users; rt reward_types; v numeric; h numeric; amt numeric; pay text; g text; r numeric;
begin
  u := _auth(p_token);
  select * into rt from reward_types where key = p->>'type' and active;
  if not found then raise exception 'INVALID_TYPE'; end if;
  h := nullif(p->>'hours', '')::numeric;
  amt := nullif(p->>'amount', '')::numeric;
  pay := case when rt.has_payment then nullif(p->>'payment', '') end;
  g := case when rt.has_game then nullif(p->>'game', '') end;
  r := _rate(u.id, rt.key);
  if rt.kind = 'hourly' then
    if h is null or h <= 0 then raise exception 'INVALID_HOURS'; end if;
    v := h * r; amt := v;
  elsif rt.kind = 'custom' then
    if amt is null then raise exception 'INVALID_AMOUNT'; end if;
    v := amt;
  elsif rt.kind = 'cash' then
    if amt is null or amt <= 0 then raise exception 'INVALID_AMOUNT'; end if;
    if coalesce(trim(p->>'note'), '') = '' then raise exception 'INVALID_NOTE'; end if;
    v := 0; pay := 'hotove';
  else
    v := r;
    if pay = 'hotove' and amt is null then raise exception 'INVALID_AMOUNT'; end if;
    amt := case when pay = 'hotove' then amt else 0 end;
  end if;
  insert into earnings (user_name, type, hours, payment, amount, value, game, note, deleted)
  values (u.name, rt.key, case when rt.kind = 'hourly' then h end, pay, amt, v, g,
          nullif(trim(p->>'note'), ''), false);
end $$;

-- ---------- Brigádníci (admin): + sazby ----------
create or replace function public.api_users(p_token uuid)
returns json language plpgsql security definer set search_path = public as $$
begin
  perform _admin(p_token);
  return (select coalesce(json_agg(x order by x.name), '[]') from (
    select u.id, u.name, u.active, u.is_admin,
      (select coalesce(json_object_agg(r.reward_key, r.rate), '{}') from user_rates r
        where r.user_id = u.id and r.rate is not null) as rates
    from users u) x);
end $$;

-- Nový brigádník dostane nástupní sazby (u typů, které ji mají nastavenou).
create or replace function public.api_add_user(p_token uuid, p_name text, p_pin text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare me public.users; nid uuid;
begin
  me := _admin(p_token);
  if coalesce(trim(p_name), '') = '' then raise exception 'INVALID'; end if;
  if p_pin !~ '^\d{4,}$' then raise exception 'WEAK_PIN'; end if;
  if exists (select 1 from users where lower(name) = lower(trim(p_name))) then raise exception 'DUPLICATE'; end if;
  insert into users (name, pin_hash, active) values (trim(p_name), crypt(p_pin, gen_salt('bf')), true)
    returning id into nid;
  insert into user_rates (user_id, reward_key, rate, updated_by)
    select nid, key, start_rate, me.name from reward_types
     where start_rate is not null and kind in ('fixed', 'hourly');
end $$;

-- Osobní sazby: p = {"hra": 500, "lastminute": null, ...}; null = standardní sazba.
create or replace function public.api_set_user_rates(p_token uuid, p_id uuid, p jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare me public.users; k text; val numeric;
begin
  me := _admin(p_token);
  if not exists (select 1 from users where id = p_id) then raise exception 'NOT_FOUND'; end if;
  for k in select jsonb_object_keys(p) loop
    if not exists (select 1 from reward_types where key = k and kind in ('fixed', 'hourly')) then
      raise exception 'INVALID';
    end if;
    val := nullif(p->>k, '')::numeric;
    if val is not null and val < 0 then raise exception 'INVALID'; end if;
    insert into user_rates (user_id, reward_key, rate, updated_at, updated_by)
    values (p_id, k, val, now(), me.name)
    on conflict (user_id, reward_key) do update
      set rate = excluded.rate, updated_at = now(), updated_by = me.name;
  end loop;
end $$;
