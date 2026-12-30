-- Categorias partilhadas (Definições → Categorias)
-- Deixa a tabela partilha guardar o tipo novo:
--   cat = uma categoria (id = out|in:nome em minúsculas; dados {t, n, c})
-- Correr uma vez no SQL Editor do Supabase (New query → colar → Run).

alter table public.partilha drop constraint if exists partilha_tipo_check;
alter table public.partilha add constraint partilha_tipo_check
  check (tipo in ('div','acerto','meta','contrib','reac','lim','limu','cat'));

select 'Categorias partilhadas prontas' as estado;
