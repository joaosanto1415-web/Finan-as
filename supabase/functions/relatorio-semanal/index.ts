// Relatório semanal das Finanças: corre ao domingo e envia um email a cada perfil (via Mailjet ou Brevo).
import { createClient } from "jsr:@supabase/supabase-js@2";

const eur = new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR" });
const money = (c) => eur.format(c / 100);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const D = (s) => new Date(s + "T12:00:00Z");
const iso = (d) => d.toISOString().slice(0, 10);
const addDays = (s, n) => { const d = D(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const mondayOf = (s) => addDays(s, -((D(s).getUTCDay() + 6) % 7));
const lisbonToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Lisbon" }).format(new Date());
const fmt = (s, o) => D(s).toLocaleDateString("pt-PT", { timeZone: "UTC", ...o });
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const weekLabel = (ws) => {
  const we = addDays(ws, 6), o = { day: "numeric", month: "long" };
  return ws.slice(5, 7) === we.slice(5, 7) ? D(ws).getUTCDate() + " a " + fmt(we, o) : fmt(ws, o) + " a " + fmt(we, o);
};

export function build(name, rows, ws) {
  const we = addDays(ws, 6), ps = addDays(ws, -7), pe = addDays(ws, -1);
  const l = rows.filter((x) => x.date >= ws && x.date <= we);
  const out = l.filter((x) => x.kind === "out");
  const sum = (v) => v.reduce((a, x) => a + Number(x.amount_cents), 0);
  const tot = sum(out), inc = sum(l.filter((x) => x.kind === "in"));
  const prev = sum(rows.filter((x) => x.kind === "out" && x.date >= ps && x.date <= pe));
  const grp = (k) => Object.entries(out.reduce((o, x) => { const n = x[k]; if (n) { (o[n] = o[n] || { v: 0, n: 0 }).v += Number(x.amount_cents); o[n].n++; } return o; }, {})).sort((a, b) => b[1].v - a[1].v);
  const cats = grp("category"), ms = grp("merchant").slice(0, 5);
  const big = [...out].sort((a, b) => b.amount_cents - a.amount_cents)[0];
  const nf = out.filter((x) => x.photos > 0).length;
  const diff = prev
    ? tot === prev ? "O mesmo que na semana anterior"
      : (tot > prev ? "Mais " : "Menos ") + Math.abs(Math.round((tot - prev) / prev * 100)) + "% do que na semana anterior (" + money(prev) + ")"
    : "Sem despesas na semana anterior";
  const label = weekLabel(ws);
  const list = [...l].sort((a, b) => a.date.localeCompare(b.date) || String(a.created_at).localeCompare(String(b.created_at)));
  const desc = (x) => [x.merchant, x.note, x.category].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(" · ");
  const sign = (x) => (x.kind === "in" ? "+" : "-") + money(Number(x.amount_cents));

  const T = ["Relatório semanal de " + name, "Semana de " + label, "", "Gastaste: " + money(tot), diff, "Receitas: " + money(inc), "Movimentos: " + l.length, ""];
  if (cats.length) { T.push("Por categoria:"); cats.forEach(([n, o]) => T.push("- " + n + ": " + money(o.v))); T.push(""); }
  if (ms.length) { T.push("Onde gastaste mais:"); ms.forEach(([n, o]) => T.push("- " + n + ": " + money(o.v) + " (" + o.n + (o.n > 1 ? " compras" : " compra") + ")")); T.push(""); }
  if (big) T.push("Maior despesa: " + money(Number(big.amount_cents)) + " em " + (big.merchant || big.note || big.category) + " (" + fmt(big.date, { day: "numeric", month: "short" }) + ")");
  if (out.length) T.push("Despesas com fatura guardada: " + nf + " de " + out.length);
  if (list.length) {
    T.push("", "Movimentos da semana:"); let d0 = "";
    for (const x of list) {
      if (x.date !== d0) { d0 = x.date; T.push("", cap(fmt(x.date, { weekday: "long", day: "numeric", month: "long" }))); }
      T.push("  " + sign(x) + "  " + desc(x) + (x.photos > 0 ? " (com fatura)" : ""));
    }
  }

  const row = (a, b, st = "") => `<tr><td style="padding:8px 0;border-bottom:1px solid #e2e6e8${st}">${a}</td><td style="padding:8px 0;border-bottom:1px solid #e2e6e8;text-align:right;white-space:nowrap;font-weight:600${st}">${b}</td></tr>`;
  const h2 = (t) => `<h2 style="font:700 18px Georgia,serif;margin:28px 0 8px;color:#14161a">${t}</h2>`;
  let H = `<div style="background:#f3f6f6;padding:24px 12px;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#14161a">
<div style="max-width:560px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden">
<div style="background:#0b5d63;color:#fff;padding:24px">
<div style="font-size:14px;opacity:.85">Relatório semanal de ${esc(name)} · ${esc(label)}</div>
<div style="font-size:14px;opacity:.85;margin-top:14px">Gastaste</div>
<div style="font:400 44px/1.05 Georgia,serif;margin-top:4px">${money(tot)}</div>
<div style="font-size:14px;opacity:.85;margin-top:8px">${esc(diff)} · Receitas ${money(inc)}</div></div>
<div style="padding:4px 24px 24px">`;
  if (cats.length) H += h2("Por categoria") + `<table style="width:100%;border-collapse:collapse;font-size:15px">${cats.map(([n, o]) => row(esc(n), money(o.v))).join("")}</table>`;
  if (ms.length) H += h2("Onde gastaste mais") + `<table style="width:100%;border-collapse:collapse;font-size:15px">${ms.map(([n, o]) => row(esc(n) + ` <span style="color:#5b6670">· ${o.n} ${o.n > 1 ? "compras" : "compra"}</span>`, money(o.v))).join("")}</table>`;
  if (big) H += `<p style="font-size:15px;margin:20px 0 0">Maior despesa: <b>${money(Number(big.amount_cents))}</b> em ${esc(big.merchant || big.note || big.category)} (${esc(fmt(big.date, { day: "numeric", month: "short" }))})</p>`;
  if (out.length) H += `<p style="font-size:14px;color:#5b6670;margin:6px 0 0">Despesas com fatura guardada: ${nf} de ${out.length}</p>`;
  if (list.length) {
    H += h2("Movimentos da semana") + `<table style="width:100%;border-collapse:collapse;font-size:15px">`; let d0 = "";
    for (const x of list) {
      if (x.date !== d0) { d0 = x.date; H += `<tr><td colspan="2" style="padding:14px 0 4px;color:#5b6670;font-size:13px">${esc(cap(fmt(x.date, { weekday: "long", day: "numeric", month: "long" })))}</td></tr>`; }
      H += row(esc(desc(x)) + (x.photos > 0 ? ` <span style="color:#0b5d63;font-size:13px">(com fatura)</span>` : ""), sign(x), x.kind === "in" ? ";color:#0b5d63" : "");
    }
    H += `</table>`;
  } else H += `<p style="font-size:15px;margin-top:20px">Sem movimentos nesta semana.</p>`;
  H += `<p style="font-size:13px;color:#5b6670;margin-top:28px">Para ver as faturas, abre a app Finanças.</p></div></div></div>`;

  return { subject: "Relatório semanal: " + label + " (" + money(tot) + ")", text: T.join("\n"), html: H };
}

function serviceKey() {
  const k = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (k) return k;
  try { return Object.values(JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}"))[0]; } catch { return ""; }
}
// Envia por Mailjet (MAILJET_API_KEY + MAILJET_SECRET_KEY) ou, em alternativa, por Brevo (BREVO_API_KEY)
async function sendMail(to, name, r) {
  const from = Deno.env.get("SENDER_EMAIL") || "";
  const mjKey = Deno.env.get("MAILJET_API_KEY"), mjSecret = Deno.env.get("MAILJET_SECRET_KEY");
  if (mjKey && mjSecret) {
    return fetch("https://api.mailjet.com/v3.1/send", {
      method: "POST",
      headers: { authorization: "Basic " + btoa(mjKey + ":" + mjSecret), "content-type": "application/json" },
      body: JSON.stringify({ Messages: [{ From: { Email: from, Name: "Finanças" }, To: [{ Email: to, Name: name || undefined }], Subject: r.subject, TextPart: r.text, HTMLPart: r.html }] }),
    });
  }
  return fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": Deno.env.get("BREVO_API_KEY") || "", "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ sender: { name: "Finanças", email: from }, to: [{ email: to, name: name || undefined }], subject: r.subject, textContent: r.text, htmlContent: r.html }),
  });
}
const json = (o, status = 200) => new Response(JSON.stringify(o, null, 1), { status, headers: { "content-type": "application/json" } });

if (typeof Deno !== "undefined" && Deno.serve) Deno.serve(async (req) => {
  const sb = createClient(Deno.env.get("SUPABASE_URL"), serviceKey(), { auth: { persistSession: false } });
  const { data: ok } = await sb.rpc("check_cron_secret", { s: req.headers.get("x-cron-secret") || "" });
  if (!ok) return json({ erro: "Não autorizado" }, 401);
  const body = await req.json().catch(() => ({}));
  const ws = body.week_start || mondayOf(lisbonToday());
  const { data: profs, error } = await sb.from("profiles").select("id,name,report_email").not("report_email", "is", null);
  if (error) return json({ erro: error.message }, 500);
  const results = [];
  for (const p of profs) {
    const { data: rows, error: e2 } = await sb.from("transactions").select("*").eq("user_id", p.id).eq("deleted", false)
      .gte("date", addDays(ws, -7)).lte("date", addDays(ws, 6)).order("date");
    if (e2) { results.push({ perfil: p.name, erro: e2.message }); continue; }
    const r = build(p.name || "", rows || [], ws);
    const res = await sendMail(p.report_email, p.name || "", r);
    results.push({ perfil: p.name, email: p.report_email, estado: res.status, detalhe: res.ok ? "enviado" : await res.text() });
  }
  return json({ semana: weekLabel(ws), resultados: results });
});
