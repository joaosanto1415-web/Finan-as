-- Coisas partilhadas entre as duas contas (João e Inês): lojas, despesas a meias, acertos, objetivos e reações.
-- E as notificações no telemóvel (tabelas e agendamento de 5 em 5 minutos).
-- Pode ser corrido mais do que uma vez sem estragar nada.

-- Quem é da casa: as contas que existem agora
create table if not exists public.casa (
  user_id uuid primary key references auth.users on delete cascade
);
insert into public.casa select id from auth.users on conflict do nothing;
alter table public.casa enable row level security;
drop policy if exists casa_ver on public.casa;
create policy casa_ver on public.casa for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.na_casa() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.casa where user_id = auth.uid())
$$;
revoke all on function public.na_casa() from public, anon;
grant execute on function public.na_casa() to authenticated;

-- As lojas (as próprias e os logótipos trocados nas que já vêm com a app)
create table if not exists public.stores (
  name text primary key check (char_length(name) between 1 and 40),
  grp text not null default '',
  category text not null default '',
  color text not null default '#55606b',
  logo text check (logo is null or char_length(logo) < 200000),
  deleted boolean not null default false,
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now()
);
drop trigger if exists t_stores on public.stores;
create trigger t_stores before update on public.stores for each row execute function public.touch_updated_at();
create index if not exists stores_updated on public.stores (updated_at);

alter table public.stores enable row level security;
drop policy if exists lojas_ver on public.stores;
drop policy if exists lojas_criar on public.stores;
drop policy if exists lojas_mudar on public.stores;
create policy lojas_ver on public.stores for select to authenticated using ((select public.na_casa()));
create policy lojas_criar on public.stores for insert to authenticated with check ((select public.na_casa()));
create policy lojas_mudar on public.stores for update to authenticated using ((select public.na_casa())) with check ((select public.na_casa()));
grant select, insert, update on public.stores to authenticated;

-- Despesas a meias, acertos de contas, objetivos, contribuições e reações
create table if not exists public.partilha (
  tipo text not null check (tipo in ('div','acerto','meta','contrib','reac','lim','limu','cat','orc','nif')),
  id text not null check (char_length(id) between 1 and 120),
  dados jsonb not null default '{}' check (pg_column_size(dados) < 20000),
  apagado boolean not null default false,
  autor uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (tipo, id)
);
drop trigger if exists t_partilha on public.partilha;
create trigger t_partilha before update on public.partilha for each row execute function public.touch_updated_at();
create index if not exists partilha_updated on public.partilha (updated_at);

alter table public.partilha enable row level security;
drop policy if exists partilha_ver on public.partilha;
drop policy if exists partilha_criar on public.partilha;
drop policy if exists partilha_mudar on public.partilha;
create policy partilha_ver on public.partilha for select to authenticated using ((select public.na_casa()));
create policy partilha_criar on public.partilha for insert to authenticated with check ((select public.na_casa()));
create policy partilha_mudar on public.partilha for update to authenticated using ((select public.na_casa())) with check ((select public.na_casa()));
grant select, insert, update on public.partilha to authenticated;

-- Avisar logo o outro telemóvel quando algo muda
do $$ begin
  alter publication supabase_realtime add table public.stores;
exception when duplicate_object then null;
end $$;
do $$ begin
  alter publication supabase_realtime add table public.partilha;
exception when duplicate_object then null;
end $$;

-- Notificações: os telemóveis que pediram avisos (cada pessoa só vê os seus)
create table if not exists public.avisos_subs (
  endpoint text primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  p256dh text not null,
  auth text not null,
  lembrete text check (lembrete is null or lembrete ~ '^[0-2][0-9]:[0-5][0-9]$'),
  orcamento boolean not null default true,
  atividade boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.avisos_subs enable row level security;
drop policy if exists avisos_meus on public.avisos_subs;
create policy avisos_meus on public.avisos_subs for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.avisos_subs to authenticated;

-- Só o servidor: chaves dos avisos e o que já foi avisado
create table if not exists public.avisos_chaves (id int primary key default 1 check (id = 1), publica text not null, privada jsonb not null);
create table if not exists public.avisos_estado (user_id uuid primary key references auth.users on delete cascade, ultimo timestamptz, enviados jsonb not null default '{}');
alter table public.avisos_chaves enable row level security;
alter table public.avisos_estado enable row level security;
revoke all on public.avisos_chaves, public.avisos_estado from anon, authenticated;
grant all on public.avisos_subs, public.avisos_chaves, public.avisos_estado to service_role;
grant select on public.partilha, public.settings to service_role;

-- De 5 em 5 minutos, a função "avisos" vê se há algo a avisar (no Supabase ficou com o endereço AVISOS, em maiúsculas)
create or replace function public.correr_avisos() returns bigint
language sql security definer set search_path = '' as $$
  select net.http_post(
    url := 'https://qfixbyovfbatmnlnmpgw.supabase.co/functions/v1/AVISOS',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000)
$$;
revoke all on function public.correr_avisos() from public, anon, authenticated;
select cron.schedule('avisos', '*/5 * * * *', 'select public.correr_avisos()');

select 'Casa partilhada pronta' as resultado, (select count(*) from public.casa) as contas_da_casa;
