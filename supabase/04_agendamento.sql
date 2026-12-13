-- Envio automático do relatório semanal: domingo às 20:00 (UTC; 20h em Lisboa no inverno, 21h no verão)
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- A função do servidor pode ler perfis e movimentos de todos (só ela)
grant usage on schema public to service_role;
grant select on public.profiles, public.transactions to service_role;

-- Senha interna: só o agendamento consegue pedir o envio
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'cron_secret')
where not exists (select 1 from vault.secrets where name = 'cron_secret');

create or replace function public.check_cron_secret(s text) returns boolean
language sql security definer set search_path = '' as $$
  select exists (select 1 from vault.decrypted_secrets where name = 'cron_secret' and decrypted_secret = s)
$$;
revoke all on function public.check_cron_secret(text) from public, anon, authenticated;
grant execute on function public.check_cron_secret(text) to service_role;

create or replace function public.enviar_relatorios(semana date default null) returns bigint
language sql security definer set search_path = '' as $$
  select net.http_post(
    url := 'https://qfixbyovfbatmnlnmpgw.supabase.co/functions/v1/relatorio-semanal',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    body := case when semana is null then '{}'::jsonb else jsonb_build_object('week_start', semana) end,
    timeout_milliseconds := 30000)
$$;
revoke all on function public.enviar_relatorios(date) from public, anon, authenticated;

select cron.schedule('relatorio-semanal', '0 20 * * 0', 'select public.enviar_relatorios()');
