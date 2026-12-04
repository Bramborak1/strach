-- Krok 2 (po nasazení nové aplikace): zavřít přímý přístup k tabulkám z webu
-- a smazat PINy v čitelné podobě. Veškerý přístup jde přes funkce api_*.
drop policy if exists "Allow read for all" on public.earnings;
drop policy if exists "Allow insert for all" on public.earnings;
alter table public.users enable row level security;
alter table public.earnings enable row level security;
alter table public.paid enable row level security;
revoke all on public.users, public.earnings, public.paid, public.reward_types, public.games,
  public.month_closings, public.sessions from anon, authenticated;
update public.users set pin = null;
alter table public.users drop column pin;
