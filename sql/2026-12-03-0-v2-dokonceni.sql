-- Dokončení v2 bez funkcí s DELETE (Supabase u nich vyžaduje potvrzení v dialogu, které nedorazí).
-- Otevření uzavřeného měsíce a smazání brigádníka doplnit později (api_set_month_closed s p_closed=false, api_delete_user).
create or replace function public.api_set_month_closed(p_token uuid, p_user text, p_month date, p_closed boolean)
returns void language plpgsql security definer set search_path = public as $$
declare u public.users;
begin
  u := _admin(p_token);
  if not p_closed then raise exception 'FORBIDDEN'; end if;
  insert into month_closings (user_name, month, closed_by)
  values (p_user, date_trunc('month', p_month)::date, u.name) on conflict do nothing;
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

revoke execute on function public._auth(uuid), public._admin(uuid), public._month_closed(text, timestamptz)
  from public, anon, authenticated;
