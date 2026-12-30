-- Cartão refeição: cada movimento passa a dizer de que carteira saiu
--   conta = ''  → conta corrente
--   conta = 'r' → cartão refeição
-- Correr uma vez no SQL Editor do Supabase (New query → colar → Run).

alter table public.transactions add column if not exists conta text not null default '';
notify pgrst, 'reload schema';

select 'Cartão refeição pronto' as estado;
