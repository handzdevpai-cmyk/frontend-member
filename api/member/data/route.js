import { json, fail } from "../../../../../billing/http.mjs";
import { claims, isExpired, snapshot, validRange, rangeSeries, rp } from "../../../../../billing/memberView.mjs";

export const dynamic = "force-dynamic";

// POST /api/member/data — body {token} from the page, or x-member-token header.
// Response is HTML fragments so the page needs no JSON rendering and no inline script.
export async function POST(request) {
  try {
    const body = await safeJson(request);
    const claim = claims(`Bearer ${body.token || request.headers.get("x-member-token") || ""}`);
    if (!claim) return json({ error: { code: "FORBIDDEN", message: "tautan tidak berlaku" } }, 403);
    const [uid, exp] = claim;

    const snap = await snapshot(uid);
    if (!snap) return json({ error: { code: "UNKNOWN_USER", message: "user tidak ada" } }, 403);
    if (isExpired(exp)) return json({ error: { code: "FORBIDDEN", message: "tautan kedaluwarsa" } }, 403);

    const range = validRange(body.from, body.to);
    if (body.from !== undefined || body.to !== undefined) {
      if (!range) return json({ error: { code: "BAD_RANGE", message: "rentang 1-90 hari" } }, 400);
      const rows = await rangeSeries(uid, range);
      return json({ ok: true, html: chartBlock(rows, range.unit, "Per") });
    }
    return json({ ok: true, expires: exp, html: pageBlocks(snap) });
  } catch (e) {
    return fail(e);
  }
}

async function safeJson(request) {
  try { return await request.json(); } catch { return {}; }
}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const rpRate = (m) => `${(Number(m) / 1e6).toLocaleString("id-ID")}`;

function chartBlock(rows, unit, title) {
  const label = { hour: "jam", day: "hari", month: "bulan" }[unit];
  if (!rows.length) return `<h3>${title} ${label}</h3><p class="muted">Tidak ada pemakaian.</p>`;
  const max = Math.max(1, ...rows.map((r) => Number(r.tokens)));
  const bars = rows.map((r) => {
    const h = (50 * Number(r.tokens)) / max;
    return `<rect x="0" y="${50 - h}" width="100" height="${h}"></rect>`;
  }).join("");
  const list = rows.map((r) =>
    `<li>${esc(r.bucket.toISOString().slice(0, 13).replace("T", " "))} UTC · ${esc(r.tokens)} token</li>`).join("");
  return `<h3>${title} ${label}</h3><svg viewBox="0 0 100 50" preserveAspectRatio="none" aria-hidden="true">${bars}</svg><ul class="small">${list}</ul>`;
}

function pageBlocks(s) {
  const u = s.user;
  const balances = `<div class="grid">
    <div class="card"><span class="cap">Saldo PAYG</span><strong>${rp(u.payg_micro)}</strong><span class="muted">dipakai terakhir: ${u.last_used_at ? esc(u.last_used_at.toISOString().slice(0, 10)) : "—"}</span></div>
    <div class="card"><span class="cap">Saldo paket</span><strong>${rp(u.pkg_micro)}</strong><span class="muted">aktif sampai: ${u.pkg_expires ? esc(u.pkg_expires.toISOString().slice(0, 10)) : "—"}</span></div>
  </div>`;

  const keys = s.keys.length
    ? `<ul>${s.keys.map((k) => `<li><code>••••${esc(k.suffix)}</code> ${esc(k.label || "")}</li>`).join("")}</ul>`
    : `<p class="muted">Belum ada API key aktif.</p>`;

  const prices = s.prices.length
    ? `<div class="scroll"><table><thead><tr><th>Combo</th><th>Input</th><th>Output</th></tr></thead><tbody>${
      s.prices.map((p) => `<tr><td><code>${esc(p.combo)}</code></td><td>${rpRate(p.input_micro)}</td><td>${rpRate(p.output_micro)}</td></tr>`).join("")
    }</tbody></table></div><p class="muted">Rupiah per juta token.</p>`
    : `<p class="muted">Belum ada harga.</p>`;

  const usage = ["hour", "day", "month"].map((u2) =>
    chartBlock(s.charts[u2], u2, u2 === "hour" ? "10 jam terakhir" : u2 === "day" ? "7 hari" : "12 bulan")).join("");

  const ledger = s.ledger.length
    ? `<div class="scroll"><table><thead><tr><th>Waktu</th><th>Jenis</th><th>Nominal</th><th>Saldo</th></tr></thead><tbody>${
      s.ledger.map((r) => `<tr><td>${esc(r.ts.toISOString().slice(0, 16).replace("T", " "))}</td><td>${esc(r.kind)}</td><td>${rp(r.amount_micro)}</td><td>${rp(r.balance_after)}</td></tr>`).join("")
    }</tbody></table></div>`
    : `<p class="muted">Belum ada transaksi.</p>`;

  return `${balances}
  <section><h2>API key aktif</h2>${keys}</section>
  <section><h2>Katalog model <span class="badge">${esc(s.tier)}</span></h2>${prices}</section>
  <section><h2>Pemakaian</h2>${usage}</section>
  <section><h2>Rentang custom (UTC)</h2>
    <form id="range"><label>Dari <input id="from" type="date" required></label>
    <label>Sampai <input id="to" type="date" required></label>
    <button type="submit">Tampilkan</button></form><div id="custom" aria-live="polite"></div>
    <p class="muted">Maksimal 90 hari.</p></section>
  <section><h2>20 transaksi terakhir</h2>${ledger}</section>`;
}