// Notificações das Finanças (web push): lembrete à noite, orçamentos a 80% e 100%, e novidades do "A dois".
// Corre de 5 em 5 minutos (pg_cron) e também responde à app: {acao:"chave"} devolve a chave pública, {acao:"teste"} envia um aviso de teste.
// As chaves VAPID são criadas aqui na primeira vez e guardadas na tabela avisos_chaves (só o servidor as lê).
import { createClient } from "jsr:@supabase/supabase-js@2";

const enc = new TextEncoder();
const b64u = (u8: Uint8Array) => btoa(String.fromCharCode(...u8)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const cat = (...a: Uint8Array[]) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
const eur = new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR" });
const money = (c: number) => eur.format(c / 100);

export async function novasChaves() {
  const k = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const pub = new Uint8Array(await crypto.subtle.exportKey("raw", k.publicKey));
  return { publica: b64u(pub), privada: await crypto.subtle.exportKey("jwk", k.privateKey) };
}

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, len: number) {
  const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, k, len * 8));
}

// RFC 8291 (aes128gcm)
export async function cifrar(payload: Uint8Array, p256dh: string, auth: string) {
  const ua = unb64u(p256dh), sec = unb64u(auth);
  const eph = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const as = new Uint8Array(await crypto.subtle.exportKey("raw", eph.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", ua, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, eph.privateKey, 256));
  const ikm = await hkdf(sec, shared, cat(enc.encode("WebPush: info\0"), ua, as), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, cat(payload, new Uint8Array([2]))));
  const rs = new Uint8Array([0, 0, 16, 0]);
  return cat(salt, rs, new Uint8Array([as.length]), as, ct);
}

export async function vapid(endpoint: string, chaves: { publica: string; privada: JsonWebKey }) {
  const aud = new URL(endpoint).origin;
  const h = b64u(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const p = b64u(enc.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: "https://joaosanto1415-web.github.io/Finan-as/" })));
  const k = await crypto.subtle.importKey("jwk", chaves.privada, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, k, enc.encode(h + "." + p)));
  return `vapid t=${h}.${p}.${b64u(sig)}, k=${chaves.publica}`;
}

async function enviar(sub: any, msg: any, chaves: any) {
  const body = await cifrar(enc.encode(JSON.stringify(msg)), sub.p256dh, sub.auth);
  return fetch(sub.endpoint, { method: "POST", headers: { Authorization: await vapid(sub.endpoint, chaves), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "43200", Urgency: "normal" }, body });
}

function serviceKey() {
  const k = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (k) return k;
  try { return Object.values(JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}"))[0] as string; } catch { return ""; }
}
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o, null, 1), { status, headers: { "content-type": "application/json", ...CORS } });
const lisboa = () => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Lisbon", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return { dia: `${p.year}-${p.month}-${p.day}`, hm: `${p.hour}:${p.minute}` };
};

async function chavesDe(sb: any) {
  const { data, error } = await sb.from("avisos_chaves").select("*").eq("id", 1).maybeSingle();
  if (error) throw new Error("Tabela avisos_chaves: " + error.message + " (correste o SQL 05?)");
  if (data) return data;
  const k = await novasChaves();
  const { error: e1 } = await sb.from("avisos_chaves").upsert({ id: 1, ...k }, { onConflict: "id", ignoreDuplicates: true });
  if (e1) throw new Error("Não consegui guardar as chaves: " + e1.message);
  const { data: d2, error: e2 } = await sb.from("avisos_chaves").select("*").eq("id", 1).single();
  if (e2) throw new Error(e2.message);
  return d2;
}

async function mandar(sb: any, subs: any[], msg: any, chaves: any, campo?: string) {
  let n = 0;
  for (const s of subs) {
    if (campo && !s[campo]) continue;
    try {
      const r = await enviar(s, msg, chaves);
      if (r.status === 404 || r.status === 410) await sb.from("avisos_subs").delete().eq("endpoint", s.endpoint);
      else if (r.ok) n++;
      else console.log("push", r.status, await r.text());
    } catch (e) { console.log("push erro", String(e)); }
  }
  return n;
}

function textoAtividade(r: any, nome: string) {
  const d = r.dados || {}, v = money(Math.abs(d.amt || 0));
  if (r.tipo === "div") return `${nome} pagou ${v}${d.m ? " no " + d.m : d.note ? " (" + d.note + ")" : ""}, a meias contigo`;
  if (r.tipo === "acerto") return `${nome} registou um acerto de contas de ${v}`;
  if (r.tipo === "meta") return `${nome} criou o objetivo ${(d.e || "") + " " + d.n}`.trim();
  if (r.tipo === "contrib") return d.amt < 0 ? `${nome} tirou ${v} de um objetivo` : `${nome} juntou ${v} a um objetivo`;
  if (r.tipo === "reac") return `${nome} reagiu com ${d.e}`;
  return "";
}

export async function ronda(sb: any) {
  const chaves = await chavesDe(sb), { dia, hm } = lisboa(), ym = dia.slice(0, 7), agora = new Date().toISOString();
  const slot = hm.slice(0, 3) + String(Math.floor(+hm.slice(3) / 5) * 5).padStart(2, "0");
  const { data: subs } = await sb.from("avisos_subs").select("*");
  const porUser: Record<string, any[]> = {};
  for (const s of subs || []) (porUser[s.user_id] ||= []).push(s);
  const { data: perfis } = await sb.from("profiles").select("id,name");
  const nomeDe = (id: string) => (perfis || []).find((p: any) => p.id === id)?.name || "A outra pessoa";
  const out: any[] = [];
  for (const [uid, ss] of Object.entries(porUser)) {
    const { data: est } = await sb.from("avisos_estado").select("*").eq("user_id", uid).maybeSingle();
    const desde = est?.ultimo || agora, enviados = est?.enviados || {};
    const r: any = { user: nomeDe(uid), enviados: 0 };
    // 1. lembrete à noite
    const lem = ss.filter((s) => s.lembrete && s.lembrete.slice(0, 5) === slot);
    if (lem.length && enviados["lem|" + dia] !== slot) {
      enviados["lem|" + dia] = slot;
      const { count } = await sb.from("transactions").select("id", { count: "exact", head: true }).eq("user_id", uid).eq("deleted", false).eq("date", dia);
      const body = count ? `Registaste ${count} ${count > 1 ? "movimentos" : "movimento"} hoje. Falta algum?` : "Ainda não registaste nada hoje. Toca para adicionar as despesas do dia.";
      r.enviados += await mandar(sb, lem, { title: "Registaste tudo hoje?", body, url: "./?add=1", tag: "lembrete" }, chaves);
    }
    // 2. novidades do "A dois"
    if (est?.ultimo) {
      const { data: novos } = await sb.from("partilha").select("*").gt("created_at", desde).neq("autor", uid).eq("apagado", false).order("created_at");
      const linhas = (novos || []).map((x: any) => textoAtividade(x, nomeDe(x.autor))).filter(Boolean);
      if (linhas.length) {
        const msg = linhas.length > 3 ? { title: "A dois", body: `${nomeDe(novos[0].autor)}: ${linhas.length} novidades`, url: "./?duo=1", tag: "duo" } : { title: "A dois", body: linhas.join("\n"), url: "./?duo=1", tag: "duo" };
        r.enviados += await mandar(sb, ss, msg, chaves, "atividade");
      }
    }
    // 3. orçamentos
    const { data: st } = await sb.from("settings").select("budgets").eq("user_id", uid).maybeSingle();
    const buds = Object.entries(st?.budgets || {}).filter(([, v]) => Number(v) > 0);
    if (buds.length && ss.some((s) => s.orcamento)) {
      const { data: tx } = await sb.from("transactions").select("category,amount_cents").eq("user_id", uid).eq("deleted", false).eq("kind", "out").gte("date", ym + "-01").lte("date", ym + "-31");
      const g: Record<string, number> = {};
      for (const x of tx || []) g[x.category] = (g[x.category] || 0) + Number(x.amount_cents);
      for (const [c, b] of buds) {
        const v = g[c] || 0, nivel = v > Number(b) ? 100 : v >= Number(b) * 0.8 ? 80 : 0, k = ym + "|" + c;
        if (nivel && (enviados[k] || 0) < nivel) {
          const body = nivel === 100 ? `Passaste o orçamento de ${c}: ${money(v)} de ${money(Number(b))}.` : `Já gastaste ${Math.round(v / Number(b) * 100)}% do orçamento de ${c} (${money(v)} de ${money(Number(b))}).`;
          if (est) r.enviados += await mandar(sb, ss, { title: nivel === 100 ? "Orçamento ultrapassado" : "Atenção ao orçamento", body, url: "./?orc=1", tag: "orc-" + c }, chaves, "orcamento");
          enviados[k] = nivel;
        }
      }
    }
    for (const k of Object.keys(enviados)) if (!k.startsWith(ym) && k !== "lem|" + dia) delete enviados[k];
    await sb.from("avisos_estado").upsert({ user_id: uid, ultimo: agora, enviados });
    out.push(r);
  }
  return out;
}

if (typeof Deno !== "undefined" && Deno.serve) Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try { return await atender(req); } catch (e) { console.log("erro", e); return json({ erro: String((e as Error)?.message || e) }, 500); }
});

async function atender(req: Request) {
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey(), { auth: { persistSession: false } });
  const cron = req.headers.get("x-cron-secret");
  if (cron) {
    const { data: ok } = await sb.rpc("check_cron_secret", { s: cron });
    if (!ok) return json({ erro: "Não autorizado" }, 401);
    return json({ hora: lisboa(), resultados: await ronda(sb) });
  }
  const jwt = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: u } = await sb.auth.getUser(jwt);
  if (!u?.user) return json({ erro: "Entra no servidor primeiro" }, 401);
  const body = await req.json().catch(() => ({}));
  const chaves = await chavesDe(sb);
  if (body.acao === "chave") return json({ chave: chaves.publica });
  if (body.acao === "teste") {
    const { data: ss } = await sb.from("avisos_subs").select("*").eq("user_id", u.user.id);
    const n = await mandar(sb, ss || [], { title: "Finanças", body: "As notificações estão a funcionar 🎉", url: "./", tag: "teste" }, chaves);
    return json({ enviados: n, telemoveis: (ss || []).length });
  }
  return json({ erro: "Ação desconhecida" }, 400);
}
