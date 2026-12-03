-- Dokončení v2 (zbytek sql/2026-12-01-1-server-api.sql, který se nenahrál).
-- Relace se při deaktivaci jen expirují (jako v živém api_logout), nemažou.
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
    if not (p->>'active')::boolean then
      update sessions set expires_at = now() where user_id = p_id and expires_at > now();
    end if;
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

revoke execute on function public._auth(uuid), public._admin(uuid), public._month_closed(text, timestamptz)
  from public, anon, authenticated;
