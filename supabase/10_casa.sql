-- Orçamento da casa a dois e lojas reconhecidas pelo NIF das faturas
-- Deixa a tabela partilha guardar os tipos novos:
--   orc = orçamento mensal das despesas a meias (id = casa; dados {v})
--   nif = loja de um NIF lido no código QR da fatura (id = NIF; dados {m})
-- Correr uma vez no SQL Editor do Supabase (New query → colar → Run).

alter table public.partilha drop constraint if exists partilha_tipo_check;
alter table public.partilha add constraint partilha_tipo_check
  check (tipo in ('div','acerto','meta','contrib','reac','lim','limu','cat','orc','nif'));

select 'Casa e faturas prontas' as estado;
