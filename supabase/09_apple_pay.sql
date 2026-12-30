-- Pagamentos com Apple Pay → "Por confirmar" na app
-- O atalho do iPhone (automação "Transação" da Carteira) chama a função registar_pagamento
-- com o código pessoal gerado na app. A função só aceita o código certo e só acrescenta pendentes.
-- Correr uma vez no SQL Editor do Supabase (New query → colar → Run).

-- 1. Códigos pessoais (só se guarda a "impressão digital" SHA-256, nunca o código)
create table if not exists public.atalho_codigos (
  user_id uuid primary key references auth.users(id) on delete cascade,
  hash text not null unique,
  criado timestamptz not null default now()
);
alter table public.atalho_codigos enable row level security;
drop policy if exists atalho_meu on public.atalho_codigos;
create policy atalho_meu on public.atalho_codigos for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.atalho_codigos to authenticated;

-- 2. Pagamentos por confirmar
create table if not exists public.pendentes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  valor_cents integer not null check (valor_cents > 0 and valor_cents <= 1000000),
  comerciante text not null default '',
  cartao text not null default '',
  criado timestamptz not null default now()
);
create index if not exists pendentes_user on public.pendentes (user_id, criado);
alter table public.pendentes enable row level security;
drop policy if exists pendentes_ver on public.pendentes;
drop policy if exists pendentes_apagar on public.pendentes;
create policy pendentes_ver on public.pendentes for select to authenticated using (user_id = (select auth.uid()));
create policy pendentes_apagar on public.pendentes for delete to authenticated using (user_id = (select auth.uid()));
grant select, delete on public.pendentes to authenticated;

-- 3. A função que o atalho chama
create or replace function public.registar_pagamento(token text, valor text, comerciante text default '', cartao text default '')
returns json language plpgsql security definer set search_path = public as $$
declare
  u uuid; v text; n numeric; c integer;
begin
  if token is null or length(token) < 20 or length(token) > 200 then raise exception 'codigo invalido'; end if;
  select a.user_id into u from public.atalho_codigos a where a.hash = encode(sha256(convert_to(token, 'UTF8')), 'hex');
  if u is null then raise exception 'codigo invalido'; end if;
  -- limites: 10 por minuto, 300 por confirmar
  if (select count(*) from public.pendentes p where p.user_id = u and p.criado > now() - interval '1 minute') >= 10
     or (select count(*) from public.pendentes p where p.user_id = u) >= 300 then
    raise exception 'demasiados pedidos';
  end if;
  -- valor: aceita "8,50 €", "€8.50", "1.234,56", "8.5"
  v := regexp_replace(coalesce(valor, ''), '[^0-9,.]', '', 'g');
  if position(',' in v) > 0 and position('.' in v) > 0 then
    if length(v) - length(regexp_replace(v, '^.*,', '')) > length(v) - length(regexp_replace(v, '^.*\.', ''))
      then v := replace(replace(v, '.', ''), ',', '.');
      else v := replace(v, ',', '');
    end if;
  else
    v := replace(v, ',', '.');
  end if;
  if v !~ '^[0-9]+(\.[0-9]+)?$' then raise exception 'valor invalido'; end if;
  n := v::numeric; c := round(n * 100);
  if c <= 0 or c > 1000000 then raise exception 'valor invalido'; end if;
  insert into public.pendentes (user_id, valor_cents, comerciante, cartao)
    values (u, c, left(trim(coalesce(comerciante, '')), 80), left(trim(coalesce(cartao, '')), 60));
  return json_build_object('ok', true);
end $$;
revoke all on function public.registar_pagamento(text, text, text, text) from public;
grant execute on function public.registar_pagamento(text, text, text, text) to anon, authenticated;

-- 4. Avisar a app logo que chega um pagamento
do $$ begin
  alter publication supabase_realtime add table public.pendentes;
exception when duplicate_object then null; end $$;

notify pgrst, 'reload schema';
select 'Apple Pay pronto' as estado;
