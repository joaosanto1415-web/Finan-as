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
- `zxing.js` + `zxing_reader.wasm`: zxing-wasm 2.2.4 (MIT), leitor de QR das faturas, carregado só quando é preciso.
- `sw.js`: service worker (cache da app). Mudar `const C='financas-vN'` quando houver alterações grandes, para forçar a atualização.
- `manifest.webmanifest`, `icon-*.png`: instalação no ecrã principal.
- `supabase/*.sql`: tabelas, regras RLS, permissões, já aplicadas por esta ordem.

## Como a app funciona
- Perfis locais `joao` e `ines` com PIN de 4 dígitos (hash SHA-256 com sal, em `localStorage` `financas.perfis`).
- Dados de cada perfil em `localStorage` `financas.v1.<perfil>`; fotos das faturas em IndexedDB `financas-faturas`, chave `<perfil>:<id>`.
- Sincronização (`doSync`): compara cada movimento com o último estado enviado (`S.syn.tx`), envia as diferenças (`upsert`, apagados com `deleted=true`) e recebe as alterações por `updated_at`. As definições (orçamentos, categorias) vão na tabela `settings`.
- Fotos encriptadas no telemóvel com AES-GCM antes de irem para o bucket `faturas` (`<uid>/<id>/<n>.bin`). A chave fica em `profiles.photo_key`, embrulhada com uma chave derivada da palavra-passe (PBKDF2). Mudar a palavra-passe volta a embrulhá-la.
- Nome e foto de perfil (Definições → Perfil): guardados no perfil local (`financas.perfis`, campos `n` e `img`) e em `S.logos.__me`, para irem com a sincronização das definições. O nome também vai para `profiles.name` (usado no email).
- Lojas partilhadas (`supabase/05_casa_partilhada.sql`): tabela `stores` (chave = nome) que as duas contas leem e escrevem (regra `na_casa()`, contas da tabela `casa`).
  No telemóvel ficam em `localStorage` `financas.lojas` (`rows`, `pull`, `dirty`), comum aos dois perfis. `syncStores` dentro do `doSync`; realtime em `stores` acorda a sincronização no outro telemóvel.
  Lojas que vêm com a app (`MERCH`/`BUILTIN`) só podem ter a foto trocada; as novas têm grupo, categoria, foto e podem ser apagadas (`deleted=true`).
  `adopt()` passa as antigas `S.merch`/`S.logos` para aqui. Se a tabela não existir, a app ignora e tenta de 5 em 5 minutos.
- "A dois" (mesmo SQL 05): tabela `partilha` (chave `tipo`+`id`; tipos `div` despesa a meias, `acerto`, `meta` objetivo, `contrib`, `reac` reação, `lim`/`limu` limites, `cat` categorias; `dados.p` = perfil `joao`/`ines`).
  No telemóvel em `localStorage` `financas.casa`; `syncCasa` dentro do `doSync`; `syncDivs` mantém as despesas a meias iguais ao movimento. Realtime também em `partilha`.
- Despesas/receitas fixas: guardadas em `S.logos.__rec` (vão com as definições). Lançadas por `runRecs()` com id `rc-<rec>-<AAAA-MM>` (o mesmo id em todos os telemóveis, para não duplicar).
- Face ID: WebAuthn local (passkey da plataforma), id da credencial em `financas.perfis` (`fid`). Só substitui o PIN neste telemóvel.
- Haptics: `hap()` usa o truque do `<input type=checkbox switch>` (iOS 18). Gestos por touch events (deslizar movimentos, cartão do saldo, folhas, puxar para sincronizar).
- Relatório semanal (segunda a domingo) e resumo do mês "em histórias" calculados na app.
- Formulário "Novo movimento" (#sheet): valor + −/+ no topo, lojas recentes (#f-rec, com "Outra" = #f-m), categorias em ícones (#f-cats, emojis em CIC), opções em botões (#f-opt: data, a meias, mensal, nota, fatura) e teclado fixo em baixo cujo botão Guardar é #f-save. A nota (#f-note) só aparece depois de tocar em #f-notew.
- Separador "Limites" (#v-lim, nav data-v=lim): limites partilhados pelos dois, na tabela `partilha` (tipo `lim`: dados {e,t,n,o}; tipo `limu`: id `AAAA-MM:<limite>:<perfil>`, dados {k,p}). Precisa de `supabase/06_limites.sql` (acrescenta os tipos à regra da tabela); sem ele a app mostra um aviso e guarda só no telemóvel. Cada um só desmarca os seus quadrados. A versão antiga em `S.logos.__lim` é migrada por `limInit()`. Definições passaram para o botão ⚙️ no cabeçalho (#gear).

- Categorias partilhadas: tipo `cat` na `partilha` (id `out|in:<nome em minúsculas>`, dados {t,n,c}). `catSync()` (no fim do `syncCasa` dentro do `doSync`) junta as dos dois em `S.cats` e aplica apagados; `catPut()` ao adicionar/remover. Precisa de `supabase/07_categorias.sql`; sem ele aparece um aviso em Definições (`C.catBad`). Orçamentos continuam por pessoa.
- Cartão refeição: cada movimento tem `w` ('' conta corrente, 'r' cartão refeição; coluna `transactions.conta`, `supabase/08_cartao_refeicao.sql`). `wOf(x)` também conta como 'r' as receitas de categorias com "refei". Sem a coluna, `doSync` reenvia sem ela (`syn.noW`) e tenta de novo de 5 em 5 minutos.
  O cartão do saldo tem 3 páginas (`wPg`: Tudo, Conta corrente, Cartão refeição; `renderWal()`, pontos `#wdots`); deslizar no cartão muda de página (o mês muda só pelas setas). No formulário, botão `#f-wal`, lembrado por loja em `suggest()`.
- Apple Pay (`supabase/09_apple_pay.sql`): o atalho do iPhone (automação "Transação") faz POST a `/rest/v1/rpc/registar_pagamento` com a publishable key (`apikey`) e {token, valor, comerciante, cartao}. A função (security definer) compara o SHA-256 do token com `atalho_codigos.hash` e insere em `pendentes` (limite 10/min).
  Na app: código gerado em Definições → Apple Pay (só o hash vai para o servidor); `syncPend` dentro do `doSync` traz `S.pend` e apaga os tratados (`S.pendDone`); cartão `#ap-card` no Resumo e diálogo `#ap` (Confirmar/Corrigir/Ignorar). `apGuess` usa o que aprendeu (`S.logos.__apm` comerciante→loja/categoria, `S.logos.__apw` cartão→carteira), depois o nome das lojas e palavras como Edenred/Pluxee para o cartão refeição.
- Definições (#v-def) em secções `<details class="dsec" data-s=...>` (perfil, contas, cats, fixas, lojas, notif, apple, serv, copia, inst, apagar); `openDefSec(k)` abre uma. Resumos dinâmicos nos `#ds-*` em `renderDef()`.
- Cartão do saldo: mostra o saldo acumulado (o que sobrou dos meses anteriores + o mês), não o saldo do mês. `accW(w,E)` usa o saldo real se existir (`walBal`), senão soma tudo até ao fim do mês (`cumBal`). Por baixo: "Sobrou de <mês>: X · Este mês: ±Y".
- Saldo real: `S.logos.__sal` {c|r: {v, d, ts}} (Definições → Contas e saldos). `walBal(w,E)` parte desse valor e soma/subtrai os movimentos dessa carteira; tocar no cartão do saldo (páginas 1 e 2) abre a secção.
- Orçamentos: "Casa a dois" (`#corc`, partilha tipo `orc` id `casa`, dados {v}; precisa de `supabase/10_casa.sql`, aviso `C.orcBad`) soma as despesas a meias do mês. "Pagamentos que se repetem" (`subsList`): mesma loja/nota em ≥3 dos últimos 6 meses com valor quase igual (±3%, ±25% em Contas/Casa), sem Supermercado/Restauração; fixas entram sempre.
- Fatura por foto (código QR da AT): `scanQR()` lê a foto com o ZXing (`zxRead`, ficheiro inteiro na resolução original e depois recortes). Leitor ao vivo `openQrScan()` (diálogo `#qrs`, getUserMedia, lê o quadrado central a cada 150 ms e guarda o fotograma como foto da fatura); abre pelo atalho Fatura do Resumo e pelo botão `#f-qr` "Ler QR". `parseAT()` tira o NIF (A), tipo (D; NC = nota de crédito → receita), data (F) e total (O); `applyAT()` preenche o formulário. Tudo no telemóvel.
  Loja pelo NIF: partilha tipo `nif` (id = NIF, dados {m}), gravado ao guardar o movimento; os dois telemóveis aprendem. Precisa de `supabase/10_casa.sql` (já inclui `nif`).
- Resumo em blocos `.rb[data-b]` (qa, av, ins, recent, cat, bym, cal, months); ordem e escondidos em `S.logos.__res` {o,h}, aplicados por `applyRes()` no fim do `renderResumo`; diálogo `#rz` (botão "Personalizar o Resumo"). `av` (avisos/A dois) não se esconde; cat/bym/cal escondem-se sem despesas no mês.
- Revisão a dois (`#rv-card`, diálogo `#rv`): semana = a atual ao domingo, senão a anterior (`revWs`). "Visto" grava na `partilha` tipo `reac` com id `rev-<segunda>-<perfil>` e dados {k:'rev:<segunda>', p, e:'✅ à revisão da semana'} (não precisa de SQL; o aviso push diz "reagiu com ✅ à revisão da semana"). Quando aparece, esconde o cartão do relatório semanal.
- Número no ícone: `setBadge(chave,n)` soma `duo` (novidades A dois), `ap` (Apple Pay por confirmar) e `rv` (a outra pessoa já viu a revisão).
- Sequência de registo (`#regstk`, `regStreak`): dias seguidos com movimentos (sem fixas `rc-`); "Hoje não gastei" guarda o dia em `S.logos.__zero`. Só aparece a partir de 3 dias.
- Testes: as secções das Definições começam fechadas; os scripts abrem-nas com um addInitScript.

## Relatório semanal por email (a funcionar)
- Edge Function `supabase/functions/relatorio-semanal`, a enviar pela Brevo (segredos `BREVO_API_KEY` e `SENDER_EMAIL`; o Mailjet só é usado se existirem `MAILJET_API_KEY` e `MAILJET_SECRET_KEY`).
- Agendada por `supabase/04_agendamento.sql` (pg_cron, domingo 20:00 UTC). Só envia a perfis com `report_email`.
- Testar: `select public.enviar_relatorios();` no SQL Editor e ver a resposta em `net._http_response`.

## Notificações (web push)
- Edge Function `supabase/functions/avisos`, no Supabase com o endereço `AVISOS` (maiúsculas; a app tenta `AVISOS` e depois `avisos`). Instalar com "Verify JWT" desligado: a função verifica o segredo do cron ou o token do utilizador).
  Gera as chaves VAPID na primeira chamada e guarda-as em `avisos_chaves`. Encriptação RFC 8291 feita à mão com WebCrypto.
- De 5 em 5 minutos (pg_cron `avisos`, em `05_casa_partilhada.sql`): lembrete à noite (hora em `avisos_subs.lembrete`, hora de Lisboa), orçamentos a 80%/100% (uma vez por mês e categoria, em `avisos_estado.enviados`) e novidades da tabela `partilha` criadas pela outra pessoa.
- `sw.js` mostra o aviso e abre a app com `?add=1`, `?duo=1` ou `?orc=1`.

## Testar
Servir a pasta (`python3 -m http.server`) e usar o Playwright com o iPhone emulado. Para a sincronização, usar um Supabase falso
(cliente em `window.supabase` que fala com um servidor em memória), com dois contextos do browser a fazer de dois telemóveis.
