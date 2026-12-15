-- Limites partilhados (separador "Limites")
-- Deixa a tabela partilha guardar dois tipos novos:
--   lim  = um limite (frase e número de vezes por mês)
--   limu = quantas vezes cada pessoa usou um limite num mês (id = AAAA-MM:limite:perfil)
-- Correr uma vez no SQL Editor do Supabase (New query → colar → Run).

alter table public.partilha drop constraint if exists partilha_tipo_check;
alter table public.partilha add constraint partilha_tipo_check
  check (tipo in ('div','acerto','meta','contrib','reac','lim','limu'));

select 'Limites partilhados prontos' as estado;
