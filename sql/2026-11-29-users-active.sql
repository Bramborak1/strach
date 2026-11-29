-- Umožní "odebrat" brigádníka bez smazání historie výdělků.
-- Spustit jednou v Supabase (SQL editor). Bezpečné: jen přidá sloupec, všichni stávající zůstanou aktivní.
alter table public.users add column if not exists active boolean not null default true;
