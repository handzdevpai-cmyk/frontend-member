"use client";
// Member dashboard. Entry is a signed, short-lived link whose token rides in the URL fragment,
// so it never reaches the server log or the Referer header. Everything renders from
// POST /api/member/data; the page never holds a database or dashboard credential.
import { useCallback, useEffect, useRef, useState } from "react";

const CSS = `/* Dashboard Stitch is served by the member portal replica. */
:root{--bg:#f6fafa;--surface:#fff;--surface-low:#f0f4f4;--ink:#171c1d;--muted:#3d494a;--line:#bcc9ca;--primary:#00666c;--primary-soft:#d8e5e6;--success:#127a4b;--success-soft:#d8f5e5;--warning:#7b5500}
*{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.45 Recursive,system-ui,sans-serif}header{position:sticky;top:0;z-index:5;height:64px;background:#fff;border-bottom:1px solid var(--line);display:flex;align-items:center;padding:0 28px;gap:12px}header b{font:600 18px/1 Armata,system-ui,sans-serif;letter-spacing:-.3px}header span{color:var(--muted);font-size:12px;border-left:1px solid var(--line);padding-left:12px}.layout{display:grid;grid-template-columns:240px minmax(0,1fr);min-height:calc(100vh - 64px)}aside{background:#fff;border-right:1px solid var(--line);padding:24px 14px;position:sticky;top:64px;height:calc(100vh - 64px)}aside nav{display:grid;gap:4px}aside a{color:var(--muted);text-decoration:none;padding:11px 14px;border-radius:999px;font-weight:500}aside a:hover,aside a.active{background:var(--primary-soft);color:var(--primary)}.profile{position:absolute;bottom:22px;left:14px;right:14px;border-top:1px solid var(--line);padding:16px 8px;color:var(--muted);font-size:12px}.avatar{display:inline-grid;place-items:center;width:34px;height:34px;border-radius:50%;background:#cdd1fe;color:#3b4063;font-weight:700;margin-right:8px;vertical-align:middle}main{max-width:1180px;width:100%;margin:0 auto;padding:34px 42px 72px}main:before{content:"Member Console · Tim Aksara Studio";display:block;color:var(--muted);font-size:12px;margin-bottom:8px}h1{font:400 30px/1.2 Armata,system-ui,sans-serif;margin:0 0 6px}h2{font-size:15px;text-transform:none;letter-spacing:0;color:var(--ink);margin:0 0 14px}h3{font-size:13px;margin:18px 0 7px;color:var(--primary)}section{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:22px;margin:18px 0;box-shadow:0 1px 2px #171c1d0a}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px}.card{background:var(--surface-low);border:0;border-radius:12px;padding:20px;display:flex;flex-direction:column;gap:5px}.card strong{font:400 28px/1.2 Armata,system-ui,sans-serif;color:var(--primary)}.cap{font-size:12px;text-transform:uppercase;letter-spacing:.6px;color:var(--muted)}.muted{color:var(--muted);font-size:13px;margin:5px 0 0}.badge{background:var(--primary);color:#fff;border-radius:999px;padding:3px 9px;font-size:11px;letter-spacing:.3px;margin-left:6px}ul{margin:8px 0;padding-left:18px}li{margin:4px 0}.small{font-size:13px;max-height:12rem;overflow:auto}code{font-family:"Source Code Pro",ui-monospace,monospace;font-size:13px}.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:13px}th,td{border-bottom:1px solid var(--line);padding:11px 10px;text-align:left;white-space:nowrap}th{color:var(--muted);font-weight:600;background:var(--surface-low)}svg{width:100%;height:5.5rem;display:block;margin:8px 0}svg rect{fill:var(--primary)}form{display:flex;flex-wrap:wrap;gap:12px;align-items:end;margin:4px 0 12px}label{display:flex;flex-direction:column;gap:5px;font-size:13px;color:var(--muted)}input{border:1px solid var(--line);border-radius:8px;padding:9px 10px;font:inherit;color:var(--ink)}button{background:var(--primary);color:#fff;border:0;border-radius:999px;padding:10px 18px;font:inherit;font-weight:600;cursor:pointer}button:hover{background:#004e53}button:disabled{opacity:.6;cursor:default}.notice{border-left:4px solid var(--warning);background:#ffeed9;padding:14px 16px;border-radius:8px;margin:18px 0}@media(max-width:760px){header{padding:0 16px;height:58px}header span{display:none}.layout{display:block}aside{position:static;height:auto;border:0;border-bottom:1px solid var(--line);padding:8px 12px}aside nav{display:flex;overflow:auto}aside a{white-space:nowrap;padding:9px 12px}.profile{display:none}main{padding:24px 16px 48px}h1{font-size:25px}section{padding:16px;margin:14px 0}}
`;

export default function MemberPage() {
  const [state, setState] = useState({ status: "idle" });
  const token = useRef("");

  const load = useCallback(async (payload) => {
    const r = await fetch("/api/member/data", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: token.current, ...payload }),
      cache: "no-store",
      credentials: "omit",
    });
    if (r.status === 403) { setState({ status: "denied" }); return null; }
    if (!r.ok) { setState({ status: "error" }); return null; }
    return r.json();
  }, []);

  useEffect(() => {
    const hash = window.location.hash.slice(1);
    window.history.replaceState(null, "", window.location.pathname);
    if (!hash) { setState({ status: "missing" }); return; }
    token.current = hash;
    load({}).then((d) => {
      if (!d) return;
      setState({ status: "ready", html: d.html, expires: d.expires });
      setTimeout(() => window.location.reload(), Math.max(0, d.expires * 1000 - Date.now()));
    }).catch(() => setState({ status: "error" }));
  }, [load]);

  async function submit(e) {
    e.preventDefault();
    const box = document.getElementById("custom");
    const from = document.getElementById("from").value;
    const to = document.getElementById("to").value;
    if (box) box.textContent = "Memuat…";
    try {
      const d = await load({ from, to });
      if (box && d) box.innerHTML = d.html;
    } catch {
      if (box) box.textContent = "Tidak tersedia";
    }
  }

  useEffect(() => {
    const form = document.getElementById("range");
    if (!form) return;
    form.addEventListener("submit", submit);
    return () => form.removeEventListener("submit", submit);
  });

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <header><b>Serambi Router</b><span>Member Console · Tim Aksara Studio</span></header>
      <div className="layout">
        <aside><nav aria-label="Navigasi utama">
          <a className="active" href="/member">Dashboard</a><a href="/member">API Key</a><a href="/member">Model</a><a href="/member">Riwayat Pemakaian</a><a href="/member">Transaksi</a><a href="/member">Bansos</a>
        </nav><div className="profile"><span className="avatar">RP</span><b>Raka Pratama</b><br /><span>Member Aktif</span></div></aside>
        <main
        dangerouslySetInnerHTML={
          state.status === "ready"
            ? { __html: state.html }
            : {
                __html:
                  state.status === "missing" || state.status === "denied"
                    ? `<div class="notice"><h2>Tautan tidak berlaku</h2><p>Minta tautan baru ke bot di chat pribadi.</p></div>`
                    : state.status === "error"
                      ? `<div class="notice"><h2>Gagal memuat</h2><p>Coba buka ulang tautannya.</p></div>`
                      : `<p class="muted">Memuat…</p>`,
              }
        }
        ></main>
      </div>
    </>
  );
}