-- Dá às contas com sessão iniciada acesso às tabelas.
-- As regras de segurança (RLS) continuam a limitar cada pessoa aos seus próprios dados.
grant usage on schema public to authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.transactions to authenticated;
grant select, insert, update on public.settings to authenticated;
