-- Napojení na administraci webu strachpodprahou.cz (Milan souhlasil 11. 12. 2026).
-- Po uložení výsledku hry v administraci webu zapíše web záznam sám, brigádník ho už nezadává znovu.
-- Jeden záznam na objednávku (earnings.web_order_id): oprava v administraci ho přepíše, storno ho smaže (deleted).
-- Web volá api_web_game ze svého serveru se sdíleným tajemstvím (nikdy z prohlížeče).
-- Spustit celý soubor v Supabase SQL editoru. Jen přidává: sloupce, jednu tabulku, funkce. Nic nemaže.
--
-- Pak nastavit tajemství (stejný řetězec dostane web do config.local.neon › staffApp › secret), např.:
--   insert into public.web_link (id, secret_hash) values (1, extensions.crypt('SEM-DLOUHY-NAHODNY-RETEZEC', extensions.gen_salt('bf')))
--   on conflict (id) do update set secret_hash = excluded.secret_hash;
-- a v aplikaci (Brigádníci › Web) každému brigádníkovi zadat číslo jeho účtu na webu (Admin webu › Uživatelé, sloupec ID).

alter table public.earnings add column if not exists web_order_id bigint;
create unique index if not exists earnings_web_order_id_uq on public.earnings (web_order_id) where web_order_id is not null;

alter table public.users add column if not exists web_user_id int;
create unique index if not exists users_web_user_id_uq on public.users (web_user_id) where web_user_id is not null;

-- tajemství webu jen jako hash; RLS bez pravidel = přístup jen přes funkce níže
create table if not exists public.web_link (
  id smallint primary key check (id = 1),
  secret_hash text not null
);
alter table public.web_link enable row level security;
revoke all on public.web_link from anon, authenticated;

-- ---------- Web → aplikace ----------
-- p: order_id (číslo objednávky), web_user_id (master na webu), room ('butcher' | 'reactor'), last_minute (bool),
--    result ('solved' | 'blown' | 'not_played' | null), payment ('kartou' | 'hotove' | 'voucher' | 'qr' | null),
--    cash (Kč přijaté hotově, jen u payment = 'hotove'), played_at (začátek hry), active (false = objednávka hru už nedrží)
-- Vrací {status}: saved | removed | nothing | unknown_user (master nemá v aplikaci propojený účet) | month_closed
create or replace function public.api_web_game(p_secret text, p jsonb)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare
  v_order bigint; rec earnings; had boolean; u users; v_at timestamptz;
  t text; g text; v numeric; pay text; amt numeric;
begin
  if not exists (select 1 from web_link where id = 1 and secret_hash = crypt(coalesce(p_secret, ''), secret_hash)) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  v_order := nullif(p->>'order_id', '')::bigint;
  if v_order is null then raise exception 'INVALID'; end if;
  v_at := coalesce(nullif(p->>'played_at', '')::timestamptz, now());

  select * into rec from earnings where web_order_id = v_order;
  had := found;
  -- uzavřený měsíc se nemění (ani původní záznam, ani nový)
  if had and not rec.deleted and _month_closed(rec.user_name, rec.created_at) then
    return json_build_object('status', 'month_closed');
  end if;

  -- hra zrušená, přesunutá jinam nebo bez výsledku: záznam pryč
  if not coalesce((p->>'active')::boolean, true) or nullif(p->>'result', '') is null then
    if had and not rec.deleted then
      update earnings set deleted = true where id = rec.id;
      return json_build_object('status', 'removed');
    end if;
    return json_build_object('status', 'nothing');
  end if;

  select * into u from users where web_user_id = nullif(p->>'web_user_id', '')::int and active;
  if not found then
    if had and not rec.deleted then update earnings set deleted = true where id = rec.id; end if;
    return json_build_object('status', 'unknown_user');
  end if;
  if _month_closed(u.name, v_at) then return json_build_object('status', 'month_closed'); end if;

  t := case when p->>'result' = 'not_played' then 'noshow'
            when coalesce((p->>'last_minute')::boolean, false) then 'lastminute'
            else 'hra' end;
  g := case p->>'room' when 'butcher' then 'reznik' when 'reactor' then 'reactor' end;
  v := _rate(u.id, t);
  pay := case when t = 'noshow' then null else nullif(p->>'payment', '') end;
  if pay is not null and pay not in ('kartou', 'hotove', 'voucher', 'qr') then raise exception 'INVALID'; end if;
  amt := case when pay = 'hotove' then coalesce(nullif(p->>'cash', '')::numeric, 0) else 0 end;

  if had then
    update earnings set user_name = u.name, type = t, hours = null, payment = pay, amount = amt, value = v, game = g,
      created_at = v_at, deleted = false
    where id = rec.id;
  else
    insert into earnings (user_name, type, hours, payment, amount, value, game, note, deleted, created_at, web_order_id)
    values (u.name, t, null, pay, amt, v, g, 'Z webu, objednávka ' || v_order, false, v_at, v_order);
  end if;
  return json_build_object('status', 'saved');
end $$;

revoke execute on function public.api_web_game(text, jsonb) from public;
grant execute on function public.api_web_game(text, jsonb) to anon;

-- ---------- Brigádníci (admin): + účet na webu ----------
create or replace function public.api_users(p_token uuid)
returns json language plpgsql security definer set search_path = public as $$
begin
  perform _admin(p_token);
  return (select coalesce(json_agg(x order by x.name), '[]') from (
    select u.id, u.name, u.active, u.is_admin, u.web_user_id,
      (select coalesce(json_object_agg(r.reward_key, r.rate), '{}') from user_rates r
        where r.user_id = u.id and r.rate is not null) as rates
    from users u) x);
end $$;

create or replace function public.api_set_web_user(p_token uuid, p_id uuid, p_web_user_id int)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform _admin(p_token);
  if p_web_user_id is not null and p_web_user_id <= 0 then raise exception 'INVALID'; end if;
  if p_web_user_id is not null and exists (select 1 from users where web_user_id = p_web_user_id and id <> p_id) then
    raise exception 'WEB_DUPLICATE';
  end if;
  update users set web_user_id = p_web_user_id where id = p_id;
end $$;
