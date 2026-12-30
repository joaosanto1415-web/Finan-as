-- Orçamento da casa a dois (Orçamentos → Casa a dois)
-- Deixa a tabela partilha guardar o tipo novo:
--   orc = orçamento mensal das despesas a meias (id = casa; dados {v})
-- Correr uma vez no SQL Editor do Supabase (New query → colar → Run).

alter table public.partilha drop constraint if exists partilha_tipo_check;
alter table public.partilha add constraint partilha_tipo_check
  check (tipo in ('div','acerto','meta','contrib','reac','lim','limu','cat','orc'));

select 'Orçamento da casa pronto' as estado;
