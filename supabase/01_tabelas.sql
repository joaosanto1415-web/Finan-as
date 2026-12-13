-- Finanças: tabelas e regras de segurança

-- Perfis (João e Inês)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null default '',
  report_email text,
  created_at timestamptz not null default now()
);

-- Movimentos (valores em cêntimos)
create table if not exists public.transactions (
  id text not null,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('in','out')),
  amount_cents bigint not null check (amount_cents > 0),
  category text not null,
  date date not null,
  note text not null default '',
  merchant text not null default '',
  photos int not null default 0,
  deleted boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists transactions_user_date on public.transactions (user_id, date);
create index if not exists transactions_user_updated on public.transactions (user_id, updated_at);

-- Orçamentos, categorias, lojas próprias e logótipos
create table if not exists public.settings (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  budgets jsonb not null default '{}',
  categories jsonb,
  merchants jsonb not null default '[]',
  logos jsonb not null default '{}',
  updated_at timestamptz not null default now()
);

-- Data de alteração automática
create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;
create trigger t_tx before update on public.transactions for each row execute function public.touch_updated_at();
create trigger t_set before update on public.settings for each row execute function public.touch_updated_at();

-- Quando alguém cria conta, cria também o perfil e as definições
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, name, report_email)
  values (new.id, coalesce(new.raw_user_meta_data->>'name', ''), new.email);
  insert into public.settings (user_id) values (new.id);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- Segurança: cada pessoa só vê e mexe no que é seu
alter table public.profiles enable row level security;
alter table public.transactions enable row level security;
alter table public.settings enable row level security;

create policy "ver o meu perfil" on public.profiles for select to authenticated
  using ((select auth.uid()) = id);
create policy "editar o meu perfil" on public.profiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

create policy "ver os meus movimentos" on public.transactions for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "criar os meus movimentos" on public.transactions for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "editar os meus movimentos" on public.transactions for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "apagar os meus movimentos" on public.transactions for delete to authenticated
  using ((select auth.uid()) = user_id);

create policy "ver as minhas definições" on public.settings for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "criar as minhas definições" on public.settings for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "editar as minhas definições" on public.settings for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Fotos das faturas (chegam já encriptadas pela app), máx. 5 MB cada
insert into storage.buckets (id, name, public, file_size_limit)
values ('faturas', 'faturas', false, 5242880)
on conflict (id) do nothing;

create policy "ver as minhas faturas" on storage.objects for select to authenticated
  using (bucket_id = 'faturas' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "guardar as minhas faturas" on storage.objects for insert to authenticated
  with check (bucket_id = 'faturas' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "trocar as minhas faturas" on storage.objects for update to authenticated
  using (bucket_id = 'faturas' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "apagar as minhas faturas" on storage.objects for delete to authenticated
  using (bucket_id = 'faturas' and (storage.foldername(name))[1] = (select auth.uid())::text);
