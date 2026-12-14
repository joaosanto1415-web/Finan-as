# Finanças: notas para o Claude

App web de finanças pessoais para iPhone (PWA), usada por duas pessoas: João e Inês.
Tudo em português de Portugal (texto da app, mensagens, commits).

## Onde está
- Código: este repositório. Publicado com GitHub Pages a partir de `main`, pasta raiz:
  https://joaosanto1415-web.github.io/Finan-as/
- Fazer push para `main` é a forma de publicar (o João pediu assim). Cada push fica no ar em 1 a 2 minutos.
- Servidor: Supabase, projeto `qfixbyovfbatmnlnmpgw` (região Europa). URL e publishable key estão em `index.html` (são públicas).
  Nunca pedir nem guardar a secret key nem a password da base de dados.
- O ambiente do Claude não chega ao Supabase: alterações à base de dados são SQL que o João cola no SQL Editor.
  Guardar cada script novo em `supabase/NN_nome.sql`.

## Ficheiros
- `index.html`: a app inteira (HTML, CSS e JS num ficheiro, script dentro de `{ }`). Logótipos das lojas embutidos como data URIs (`BUILTIN`).
- `supabase.js`: supabase-js 2.119.2 (UMD), servido localmente.
- `sw.js`: service worker (cache da app). Mudar `const C='financas-vN'` quando houver alterações grandes, para forçar a atualização.
- `manifest.webmanifest`, `icon-*.png`: instalação no ecrã principal.
- `supabase/*.sql`: tabelas, regras RLS, permissões, já aplicadas por esta ordem.

## Como a app funciona
- Perfis locais `joao` e `ines` com PIN de 4 dígitos (hash SHA-256 com sal, em `localStorage` `financas.perfis`).
- Dados de cada perfil em `localStorage` `financas.v1.<perfil>`; fotos das faturas em IndexedDB `financas-faturas`, chave `<perfil>:<id>`.
- Sincronização (`doSync`): compara cada movimento com o último estado enviado (`S.syn.tx`), envia as diferenças (`upsert`, apagados com `deleted=true`) e recebe as alterações por `updated_at`. As definições (orçamentos, categorias) vão na tabela `settings`.
- Fotos encriptadas no telemóvel com AES-GCM antes de irem para o bucket `faturas` (`<uid>/<id>/<n>.bin`). A chave fica em `profiles.photo_key`, embrulhada com uma chave derivada da palavra-passe (PBKDF2). Mudar a palavra-passe volta a embrulhá-la.
- Nome e foto de perfil (Definições → Perfil): guardados no perfil local (`financas.perfis`, campos `n` e `img`) e em `S.logos.__me`, para irem com a sincronização das definições. O nome também vai para `profiles.name` (usado no email).
- Lojas partilhadas (`supabase/05_lojas_partilhadas.sql`): tabela `stores` (chave = nome) que as duas contas leem e escrevem (regra `na_casa()`, contas da tabela `casa`).
  No telemóvel ficam em `localStorage` `financas.lojas` (`rows`, `pull`, `dirty`), comum aos dois perfis. `syncStores` dentro do `doSync`; realtime em `stores` acorda a sincronização no outro telemóvel.
  Lojas que vêm com a app (`MERCH`/`BUILTIN`) só podem ter a foto trocada; as novas têm grupo, categoria, foto e podem ser apagadas (`deleted=true`).
  `adopt()` passa as antigas `S.merch`/`S.logos` para aqui. Se a tabela não existir, a app ignora e tenta de 5 em 5 minutos.
- Relatório semanal (segunda a domingo) e resumo do mês "em histórias" calculados na app.

## Relatório semanal por email (a funcionar)
- Edge Function `supabase/functions/relatorio-semanal`, a enviar pela Brevo (segredos `BREVO_API_KEY` e `SENDER_EMAIL`; o Mailjet só é usado se existirem `MAILJET_API_KEY` e `MAILJET_SECRET_KEY`).
- Agendada por `supabase/04_agendamento.sql` (pg_cron, domingo 20:00 UTC). Só envia a perfis com `report_email`.
- Testar: `select public.enviar_relatorios();` no SQL Editor e ver a resposta em `net._http_response`.

## Testar
Servir a pasta (`python3 -m http.server`) e usar o Playwright com o iPhone emulado. Para a sincronização, usar um Supabase falso
(cliente em `window.supabase` que fala com um servidor em memória), com dois contextos do browser a fazer de dois telemóveis.
