-- Guarda a chave das faturas, protegida pela palavra-passe de cada um
alter table public.profiles add column if not exists photo_key text;
