// Member portal stage: replika frontend /member Handzrouter (src/app/member/page.js),
// backend billing/memberView.mjs (DB handzrouter, read-only). Satu file, tanpa framework.
import http from "node:http";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { BillingError } from "/root/handzrouter/billing/core.mjs";
import { claims, isExpired, mintSession, snapshot, validRange, rangeSeries, rp, usageHistory, topupHistory, memberBansos, memberReferral, catalogPrices } from "/root/handzrouter/billing/memberView.mjs";

const port = Number(process.env.MEMBER_PORT || "21482");
const hash = (s) => createHash("sha256").update(s).digest("base64");
const json = (res, data, status = 200) => { res.statusCode = status; res.end(JSON.stringify(data)); };
const failJson = (res, err) => {
  if (err instanceof BillingError) return json(res, { error: { code: err.code, message: err.message } }, err.status);
  console.error("[member:portal]", err);
  json(res, { error: { code: "INTERNAL", message: "Layanan sedang sibuk. Coba lagi." } }, 500);
};
const readBody = (req) => new Promise((resolve, reject) => {
  let s = ""; req.on("data", (c) => { s += c; }); req.on("end", () => resolve(s)); req.on("error", reject);
});

// ---- CSS: salinan persis src/app/member/page.js ----
const CSS = `
:root{--bg:#f6fafa;--surface:#fff;--surface-low:#f0f4f4;--ink:#171c1d;--muted:#3d494a;--line:#bcc9ca;--primary:#00666c;--primary-soft:#d8e5e6;--success:#127a4b;--success-soft:#d8f5e5;--warning:#7b5500}
*{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.45 Recursive,system-ui,sans-serif}header{position:sticky;top:0;z-index:5;height:64px;background:#fff;border-bottom:1px solid var(--line);display:flex;align-items:center;padding:0 28px;gap:12px}header b{font:600 18px/1 Armata,system-ui,sans-serif;letter-spacing:-.3px}header span{color:var(--muted);font-size:12px;border-left:1px solid var(--line);padding-left:12px}.layout{display:grid;grid-template-columns:240px minmax(0,1fr);min-height:calc(100vh - 64px)}aside{background:#fff;border-right:1px solid var(--line);padding:24px 14px;position:sticky;top:64px;height:calc(100vh - 64px)}aside nav{display:grid;gap:4px}aside a{color:var(--muted);text-decoration:none;padding:11px 14px;border-radius:999px;font-weight:500}aside a:hover,aside a.active{background:var(--primary-soft);color:var(--primary)}.profile{position:absolute;bottom:22px;left:14px;right:14px;border-top:1px solid var(--line);padding:16px 8px;color:var(--muted);font-size:12px}.avatar{display:inline-grid;place-items:center;width:34px;height:34px;border-radius:50%;background:#cdd1fe;color:#3b4063;font-weight:700;margin-right:8px;vertical-align:middle}main{max-width:1180px;width:100%;margin:0 auto;padding:34px 42px 72px}main:before{content:"Member Console · Tim Aksara Studio";display:block;color:var(--muted);font-size:12px;margin-bottom:8px}h1{font:400 30px/1.2 Armata,system-ui,sans-serif;margin:0 0 6px}h2{font-size:15px;text-transform:none;letter-spacing:0;color:var(--ink);margin:0 0 14px}h3{font-size:13px;margin:18px 0 7px;color:var(--primary)}section{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:22px;margin:18px 0;box-shadow:0 1px 2px #171c1d0a}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px}.card{background:var(--surface-low);border:0;border-radius:12px;padding:20px;display:flex;flex-direction:column;gap:5px}.card strong{font:400 28px/1.2 Armata,system-ui,sans-serif;color:var(--primary)}.cap{font-size:12px;text-transform:uppercase;letter-spacing:.6px;color:var(--muted)}.muted{color:var(--muted);font-size:13px;margin:5px 0 0}.badge{background:var(--primary);color:#fff;border-radius:999px;padding:3px 9px;font-size:11px;letter-spacing:.3px;margin-left:6px}ul{margin:8px 0;padding-left:18px}li{margin:4px 0}.small{font-size:13px;max-height:12rem;overflow:auto}code{font-family:"Source Code Pro",ui-monospace,monospace;font-size:13px}.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:13px}th,td{border-bottom:1px solid var(--line);padding:11px 10px;text-align:left;white-space:nowrap}th{color:var(--muted);font-weight:600;background:var(--surface-low)}svg{width:100%;height:5.5rem;display:block;margin:8px 0}svg rect{fill:var(--primary)}form{display:flex;flex-wrap:wrap;gap:12px;align-items:end;margin:4px 0 12px}label{display:flex;flex-direction:column;gap:5px;font-size:13px;color:var(--muted)}input{border:1px solid var(--line);border-radius:8px;padding:9px 10px;font:inherit;color:var(--ink)}button{background:var(--primary);color:#fff;border:0;border-radius:999px;padding:10px 18px;font:inherit;font-weight:600;cursor:pointer}button:hover{background:#004e53}button:disabled{opacity:.6;cursor:default}.notice{border-left:4px solid var(--warning);background:#ffeed9;padding:14px 16px;border-radius:8px;margin:18px 0}@media(max-width:760px){header{padding:0 16px;height:58px}header span{display:none}.layout{display:block}aside{position:static;height:auto;border:0;border-bottom:1px solid var(--line);padding:8px 12px}aside nav{display:flex;overflow:auto}aside a{white-space:nowrap;padding:9px 12px}.profile{display:none}main{padding:24px 16px 48px}h1{font-size:25px}section{padding:16px;margin:14px 0}}
`;

// ---- Client: port logika page.js (token di fragment, fetch /api/member/data, auto-reload) ----
const script = `(async()=>{
 const main=document.getElementById("main");
 const notice=(h,p)=>'<div class="notice"><h2>'+h+'</h2><p>'+p+'</p></div>';
 const load=async(payload={})=>{
  const r=await fetch("/api/member/data",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(Object.assign({token:token},payload)),cache:"no-store",credentials:"omit"});
  if(r.status===403){main.innerHTML=notice("Tautan tidak berlaku","Minta tautan baru ke bot di chat pribadi.");return null}
  if(!r.ok){main.innerHTML=notice("Gagal memuat","Coba buka ulang tautannya.");return null}
  return r.json();
 };
 const hash=location.hash.slice(1);
 const token=sessionStorage.getItem("member_token")||hash;
 history.replaceState(null,"",location.pathname);
 if(!token){main.innerHTML=notice("Tautan tidak berlaku","Minta tautan baru ke bot di chat pribadi.");return}
 sessionStorage.setItem("member_token",token);
 let d=null;
 try{d=await load({})}catch{main.innerHTML=notice("Gagal memuat","Coba buka ulang tautannya.");return}
 if(!d)return;
 main.innerHTML=d.html;
 const sections=[...main.querySelectorAll("section")];
 const balances=main.querySelector(".grid");
 const nav=[...document.querySelectorAll("[data-view]")];
 const titles={dashboard:"Dashboard API & Saldo",apikey:"API Key Member",model:"Model AI Tersedia",riwayat:"Riwayat Pemakaian",transaksi:"Transaksi & Saldo",bansos:"Bansos", referral:"Referral"};
 let bansos;
 const selectView=(view)=>{
  nav.forEach(a=>a.classList.toggle("active",a.dataset.view===view));
  main.querySelector("h1")?.remove();
  const h=document.createElement("h1");h.textContent=titles[view]||titles.dashboard;main.prepend(h);
  if(balances) balances.hidden=view!=="dashboard";
  sections.forEach((s,i)=>{s.hidden=!((view==="apikey"&&i===0)||(view==="model"&&i===1)||(view==="riwayat"&&(i===2||i===3))||(view==="transaksi"&&i===4));});
  if(bansos) bansos.remove();
  if(view==="bansos"){bansos=document.createElement("section");bansos.dataset.bansos="1";bansos.innerHTML='<h2>Akses Bansos</h2><p class="muted">Belum ada program bansos aktif untuk akun ini.</p>';main.append(bansos)}
 };
 nav.forEach(a=>a.addEventListener("click",e=>{e.preventDefault();selectView(a.dataset.view)}));
 selectView("dashboard");
 setTimeout(()=>location.reload(),Math.max(0,d.expires*1000-Date.now()));
 const form=document.getElementById("range");
 if(form)form.addEventListener("submit",async(e)=>{
  e.preventDefault();
  const from=document.getElementById("from").value,to=document.getElementById("to").value;
  const box=document.getElementById("custom");
  if(box)box.textContent="Memuat…";
  try{const r=await load({from,to});if(box&&r)box.innerHTML=r.html}
  catch{if(box)box.textContent="Tidak tersedia"}
 });
})()`;

const viewFiles = {landing:"landing-stitch.html", dashboard:"dashboard-stitch.html", apikey:"apikey-stitch.html", model:"model-stitch.html", paket:"paket-stitch.html", riwayat:"riwayat-stitch.html", transaksi:"transaksi-stitch.html", bansos:"bansos-stitch.html", referral:"referral-stitch.html", invalid:"invalid-stitch.html"};
const viewTitles = {landing:"Gateway AI Berbasis Saldo Rupiah", dashboard:"Dashboard API & Kuota", apikey:"API Key Member", model:"Model AI Tersedia", paket:"Paket Token Model", riwayat:"Riwayat Pemakaian", transaksi:"Transaksi & Saldo", bansos:"Bansos", referral:"Referral", invalid:"Tautan Tidak Berlaku"};
const renderShell = (view) => {
  const file = viewFiles[view] || viewFiles.dashboard;
  const html = readFileSync(new URL(file, import.meta.url), "utf8");
  const title = viewTitles[view] || viewTitles.dashboard;
  const gate = `<script>function bindMemberMetrics(m){const set=(id,v)=>{const e=document.getElementById(id);if(e)e.textContent=v};set("metric-7d-requests",m.last7d.requests.toLocaleString("id-ID"));set("metric-7d-success",m.last7d.requests?m.last7d.successRate.toLocaleString("id-ID")+"%":"Tidak tersedia");set("metric-7d-latency",m.last7d.latency);set("metric-total-requests",m.total.requests.toLocaleString("id-ID"));set("metric-total-success",m.total.requests?m.total.successRate.toLocaleString("id-ID")+"%":"Tidak tersedia");set("metric-total-latency",m.total.latency)};
(async()=>{
  const notice = message => { const main=document.querySelector("main") || document.body; main.textContent=message; };
  try {
    const hash=location.hash.slice(1), token=hash||sessionStorage.getItem("member_token");
    history.replaceState(null,"",location.pathname+location.search);
    if(!token) return location.replace(location.pathname+"?view=invalid");
    sessionStorage.setItem("member_token",token);
    const r=await fetch("/api/member/data",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({token,view:new URLSearchParams(location.search).get("view")||"dashboard"}),credentials:"omit",signal:AbortSignal.timeout(10000)});
    if(r.status===403) { sessionStorage.removeItem("member_token"); return location.replace(location.pathname+"?view=invalid"); }
    if(!r.ok) throw Error("HTTP "+r.status);
    const {data:x,session,expires}=await r.json();
    if(!x) throw Error("Data tidak tersedia");
    if(session) sessionStorage.setItem("member_token",session);
    if(expires) setTimeout(()=>location.reload(),Math.max(0,expires*1000-Date.now()));
    const set=(id,v)=>{const e=document.getElementById(id);if(e)e.textContent=v};
    const fmt=n=>Number(n).toLocaleString("id-ID");
    set("member-payg",x.payg);
    set("header-payg",x.payg);
    const viewNow=new URLSearchParams(location.search).get("view")||"dashboard";
    set("member-pkg-expiry",x.masa?(viewNow==="riwayat"?x.masa.value:x.masa.label+": "+x.masa.value):"Masa aktif tidak tersedia");
    if(x.masa){const paket=x.masa.source==="paket";set("masa-badge",paket?"Paket":"Saldo");set("masa-sub",paket?"Masa aktif paket":"Masa aktif saldo");
      const badge=document.getElementById("saldo-badge"),dot=document.getElementById("saldo-dot"),st=document.getElementById("saldo-state");
      if(badge&&dot&&st){const map={active:["Aktif","bg-success-container text-on-success-container","bg-success"],inactive:["Tenggang","bg-light-tertiary-container text-light-on-tertiary-container","bg-light-tertiary"],expired:["Berakhir","bg-light-error-container text-light-on-error-container","bg-light-error"],disabled:["Belum Aktif","bg-light-surface-container-high text-light-on-surface-variant","bg-light-on-surface-variant"]};
        const [t,b,d]=map[x.masa.state]||map.disabled;
        st.textContent=t;badge.className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full "+b+" shrink-0";dot.className="w-1.5 h-1.5 rounded-full "+d;}}
    if(x.username){set("member-name","@"+x.username);const av=document.getElementById("member-avatar");if(av)av.textContent=x.username[0].toUpperCase();}
    const rel=(iso)=>{const m=Math.max(0,Math.round((Date.now()-new Date(iso))/60000));if(m<1)return"baru saja";if(m<60)return m+" menit lalu";const h=Math.round(m/60);if(h<24)return h+" jam lalu";return Math.round(h/24)+" hari lalu"};
    const badgeOn=(id,dot,st,on,label)=>{const b=document.getElementById(id),d=document.getElementById(dot),s=document.getElementById(st);if(b&&d&&s){s.textContent=label;b.className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full shrink-0 "+(on?"bg-success-container text-on-success-container":"bg-light-surface-container-high text-light-on-surface-variant");d.className="w-1.5 h-1.5 rounded-full "+(on?"bg-success":"bg-light-on-surface-variant");}};
    const rk=x.regularKey,pk=x.paketKey,p0=x.packages?.[0];
    set("regular-key-mask",rk?"sr_live_••••••••••••"+rk.suffix:"Belum ada API Key Regular");
    badgeOn("regular-badge","regular-dot","regular-status",!!rk,"Aktif");
    if(!rk) badgeOn("regular-badge","regular-dot","regular-status",false,"Tidak aktif");
    set("regular-updated-at",rk?(rk.lastUsedAt?"Dipakai "+rel(rk.lastUsedAt):"Belum pernah dipakai"):"—");
    set("paket-key-mask",pk?"sr_live_••••••••••••"+pk.suffix:"Belum ada API Key Paket");
    badgeOn("paket-badge","paket-dot","paket-state",!!pk,"Terikat Paket");
    if(!pk) badgeOn("paket-badge","paket-dot","paket-state",false,"Tidak aktif");
    set("paket-active-name",(pk&&pk.packageName)||p0?.name||"Belum ada paket aktif");
    const pm=(pk&&pk.models?.length?pk.models:p0?.models)||[];
    set("paket-updated-at",(pk||p0)?fmt(pk?pk.remaining:p0.remaining)+" token · "+(pm.join(" · ")||"Tidak tersedia"):"—");
    const cc=document.getElementById("curl-example-code");
    if(cc){const first=x.prices?.find(p=>p.availability==="dijual")?.combo;cc.dataset.regularModel=first||"model-anda";cc.dataset.paketModel=pm[0]||"model-paket";const tr=document.getElementById("tab-example-regular");if(tr)tr.click();}
    if(x.metrics) bindMemberMetrics(x.metrics);
    const note=document.getElementById("paket-aktif-note");
    if(note)note.textContent=pk?" · Menggunakan jalur API Key Paket":(p0?" · API Key Paket belum tersedia":"");
    const pBadge=document.getElementById("paket-aktif-badge"),pDot=document.getElementById("paket-aktif-dot"),pState=document.getElementById("paket-aktif-state"),pBar=document.getElementById("paket-aktif-bar");
    if(p0){set("paket-aktif-name",p0.name);set("paket-aktif-models",(p0.models||[]).join(" · ")||"Tidak tersedia");set("paket-aktif-quota",fmt(p0.remaining)+" / "+fmt(p0.quotaTotal)+" token");
      if(pBadge&&pDot&&pState){pBadge.className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container shrink-0";pDot.className="w-1.5 h-1.5 rounded-full bg-success";pState.textContent="Aktif";}
      if(pBar)pBar.style.width=Math.max(0,Math.min(100,p0.percent))+"%";}
    else{set("paket-aktif-name","Belum ada paket aktif");set("paket-aktif-models","Aktifkan paket melalui bot Telegram");set("paket-aktif-quota","—");if(pBar)pBar.style.width="0%";}
    const pActName=document.getElementById("paket-active-name");
    if(pActName){
      set("paket-active-name",p0?"Paket Aktif: "+p0.name:"Belum ada paket aktif");
      set("paket-active-models",p0?((p0.models||[]).join(" · ")||"Tidak tersedia"):"Aktifkan paket melalui bot atau admin");
      set("paket-active-quota",p0?fmt(p0.remaining)+" / "+fmt(p0.quotaTotal):"—");
      const pActBar=document.getElementById("paket-active-bar");if(pActBar)pActBar.style.width=(p0?Math.max(0,Math.min(100,p0.percent)):0)+"%";
      badgeOn("paket-active-badge","paket-active-dot","paket-active-state",!!p0,p0?"Aktif":"Tidak aktif");
    }
    const pList=document.getElementById("paket-katalog-list");
    if(pList){
      const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
      const cards=(x.catalog||[]).map(p=>{
        const art=document.createElement("article");
        art.className="paket-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-6 flex flex-col justify-between gap-5";
        const priceText="Rp "+fmt(p.priceIdr);
        const chips=(p.models||[]).map(mm=>'<span class="font-mono text-mono-sm px-2.5 py-1 rounded bg-light-surface-container-low border border-light-outline-variant text-light-on-surface">'+esc(mm)+'</span>').join("");
        const label=(x.packages||[]).some(g=>g.name===p.name)?"Tambah Kuota Paket":"Beli Paket";
        art.innerHTML='<div class="flex flex-col gap-3"><div class="flex items-center justify-between gap-2"><div class="flex flex-wrap gap-1.5">'+(chips||'<span class="font-mono text-mono-sm text-light-on-surface-variant">-</span>')+'</div><span class="px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm">Tersedia</span></div><div class="flex items-baseline justify-between gap-3"><h2 class="font-title text-title-lg text-light-on-surface">'+esc(p.name)+'</h2><span class="font-headline text-headline-md text-light-primary tabular-nums">'+priceText+'</span></div><p class="font-body text-body-md text-light-on-surface-variant">Kuota '+fmt(p.tokens)+' token khusus model <span class="font-mono text-mono-sm text-light-on-surface">'+esc((p.models||[]).join(" · ")||"Tidak tersedia")+'</span>.</p></div><div class="flex flex-col gap-3 pt-4 border-t border-light-outline-variant"><div class="flex items-center justify-between text-body-md"><span class="font-label text-label-md text-light-on-surface-variant">Kuota Token</span><span class="font-label text-label-lg text-light-on-surface tabular-nums">'+fmt(p.tokens)+' token</span></div><div class="flex items-center justify-between text-body-md"><span class="font-label text-label-md text-light-on-surface-variant">Masa Aktif</span><span class="font-label text-label-md text-light-on-surface">'+fmt(p.activeDays)+' hari</span></div><button type="button" data-buy-paket="'+esc(p.name)+'" data-buy-model="'+esc((p.models||[]).join(" · ")||"-")+'" data-buy-price="'+esc(priceText)+'" class="buy-paket-btn w-full mt-1 px-4 py-2.5 rounded-full bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-lg transition-colors duration-state-change">'+label+'</button></div>';
        return art;
      });
      if(cards.length) pList.replaceChildren(...cards);
      else pList.innerHTML='<div class="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-6 font-body text-body-md text-light-on-surface-variant">Belum ada paket token tersedia.</div>';
    }
    if(x.history) bindMemberHistory(x);
    if(x.transactions) bindMemberTransactions(x.transactions);
    if(x.bansos) bindMemberBansos(x.bansos);
    if(x.referral) bindMemberReferral(x.referral);
    const body=document.querySelector("#model-table-body");
    if(body && x.prices?.length) {
      body.replaceChildren(...x.prices.map(p=>{
        const row=document.createElement("tr");
        const values=[p.combo,p.maxInput?fmt(p.maxInput):"Tidak tersedia",p.maxOutput?fmt(p.maxOutput):"Tidak tersedia","Rp "+fmt(Number(p.input)/1e6),"Rp "+fmt(Number(p.output)/1e6)];
        values.forEach((v,i)=>{const cell=document.createElement("td");cell.className="px-5 py-4";
          if(i>0){const sp=document.createElement("span");sp.className="font-body text-body-md tabular-nums "+(i<=2?"text-light-on-surface-variant":"text-light-on-surface");sp.textContent=v;cell.append(sp);}else cell.textContent=v;
          if(i===0){const b=document.createElement("button");b.type="button";b.className="copy-model-btn w-7 h-7 rounded-full bg-light-surface-container-low text-light-on-surface-variant hover:text-light-on-surface inline-flex items-center justify-center shrink-0 transition-colors duration-state-change";b.dataset.copyModel=v;b.setAttribute("aria-label","Salin ID model "+v);b.innerHTML='<span class="material-symbols-outlined text-label-lg" aria-hidden="true">content_copy</span>';cell.className="px-5 py-4";const w=document.createElement("div");w.className="flex items-center gap-2";const t=document.createElement("span");t.className="font-mono text-mono-sm text-light-on-surface";t.textContent=v;w.append(t,b);cell.textContent="";cell.append(w)}
          row.append(cell)});
        const st=document.createElement("td");st.className="px-5 py-4";
        const badge=document.createElement("span");badge.setAttribute("role","status");
        const avMap={dijual:["Aktif","bg-success-container text-on-success-container","bg-success"],reseller:["Reseller","bg-light-tertiary-container text-light-on-tertiary-container","bg-light-tertiary"],tim:["Internal","bg-light-tertiary-container text-light-on-tertiary-container","bg-light-tertiary"],ditahan:["Ditahan","bg-light-tertiary-container text-light-on-tertiary-container","bg-light-tertiary"]};
        const [avLabel,avBg,avDot]=avMap[p.availability]||avMap.dijual;
        badge.className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full shrink-0 "+avBg;
        const dot=document.createElement("span");dot.className="w-1.5 h-1.5 rounded-full "+avDot;dot.setAttribute("aria-hidden","true");
        const lbl=document.createElement("span");lbl.className="font-label text-label-md";lbl.textContent=avLabel;
        badge.append(dot,lbl);st.append(badge);row.append(st);
        return row;
      }));
    }
    const bars=document.getElementById("usage-bars");
    const drawUsage=(rows,total,days)=>{
      if(!bars||!rows?.length)return;
      const max=Math.max(...rows.map(r=>r.tokens),0);
      set("usage-total-label",max?fmt(total)+" token":"Belum ada pemakaian");
      set("usage-peak",max?"Puncak: "+fmt(max)+" token":"—");
      set("usage-sub-label",days+" hari terakhir (UTC)");
      bars.className="grid items-end h-48 pt-4 border-t border-light-outline-variant "+(days===7?"grid-cols-7 gap-4":"grid-cols-[repeat(30,minmax(0,1fr))] gap-1");
      bars.replaceChildren(...rows.map(r=>{
        const col=document.createElement("div"), bar=document.createElement("div"), day=document.createElement("span");
        col.className="flex flex-col items-center gap-2 h-full justify-end";
        bar.className="w-full rounded-sm "+(max&&r.tokens===max?"bg-light-primary":"bg-light-surface-variant");
        bar.style.height=(max?Math.round(r.tokens/max*85):0)+"%";
        bar.title=fmt(r.tokens)+" token";
        if(days===7){day.textContent=new Intl.DateTimeFormat("id-ID",{weekday:"short",timeZone:"UTC"}).format(new Date(r.bucket));}
        else{day.textContent=new Date(r.bucket).getUTCDate();day.className="text-[9px] text-light-on-surface-variant";}
        col.append(bar,day);return col;
      }));
    };
    if(x.chart7d?.length) drawUsage(x.chart7d,x.tokens7d,7);
    const rbtns=[...document.querySelectorAll(".usage-range-btn")];
    rbtns.forEach(b=>b.addEventListener("click",()=>{
      rbtns.forEach(o=>{const on=o===b;o.setAttribute("aria-selected",String(on));
        o.className="usage-range-btn px-3 py-1 rounded-full transition-colors duration-state-change "+(on?"bg-light-surface-container-lowest text-light-on-surface":"text-light-on-surface-variant hover:text-light-on-surface");});
      const d30=b.dataset.range==="30d";
      drawUsage(d30?x.chart30d:x.chart7d,d30?x.tokens30d:x.tokens7d,d30?30:7);
    }));
  } catch { notice("Data gagal dimuat. Muat ulang halaman untuk mencoba lagi."); }
})();</script>`;
  const titled = html.replace(/<title>[^<]*<\/title>/, `<title>Serambi Router — ${title}</title>`);
  return (view === "invalid" || view === "landing") ? titled : titled.replace("</body>", `${gate}</body>`);
};
// Landing page is public: title + live tariff table (combo dijual, tier member) rendered server-side.
const renderLanding = async () => {
  let html = renderShell("landing");
  const fmt = (n) => Number(n).toLocaleString("id-ID");
  const row = (combo, ctx, inp, out) => `<tr data-status="aktif">
  <td class="px-5 py-3.5"><span class="font-mono text-mono-sm text-light-on-surface">${esc(combo)}</span></td>
  <td class="px-5 py-3.5"><span class="font-body text-body-md text-light-on-surface-variant tabular-nums">${ctx}</span></td>
  <td class="px-5 py-3.5"><span class="font-body text-body-md text-light-on-surface tabular-nums">${inp}</span></td>
  <td class="px-5 py-3.5"><span class="font-body text-body-md text-light-on-surface tabular-nums">${out}</span></td>
  <td class="px-5 py-3.5"><span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-success-container text-on-success-container"><span class="w-1.5 h-1.5 rounded-full bg-success" aria-hidden="true"></span><span class="font-label text-label-md">Aktif</span></span></td>
</tr>`;
  let rows;
  try {
    const prices = await catalogPrices("member");
    rows = prices.filter((p) => p.availability === "dijual")
      .map((p) => row(p.combo, p.context_length ? fmt(p.context_length) : "Tidak tersedia", "Rp " + fmt(Number(p.input_micro) / 1e6), "Rp " + fmt(Number(p.output_micro) / 1e6)))
      .join("\n");
  } catch (e) { console.error("[member:landing]", e); }
  if (!rows) rows = '<tr><td colspan="5" class="px-5 py-3.5"><span class="font-body text-body-md text-light-on-surface-variant">Katalog tidak tersedia.</span></td></tr>';
  return html.replace('<tbody id="landing-model-tbody" class="divide-y divide-light-outline-variant"></tbody>',
    `<tbody id="landing-model-tbody" class="divide-y divide-light-outline-variant">\n${rows}\n</tbody>`);
};

// ---- HTML fragmen: salinan persis src/app/api/member/data/route.js ----
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const rpRate = (m) => `${(Number(m) / 1e6).toLocaleString("id-ID")}`;
// Format tanggal WIB persis format bot: "19-01-2027 22:51 WIB".
const fmtWIB = (d) => {
  const w = new Date(new Date(d).getTime() + 7 * 3600e3);
  const p = (n) => String(n).padStart(2, "0");
  return `${p(w.getUTCDate())}-${p(w.getUTCMonth() + 1)}-${w.getUTCFullYear()} ${p(w.getUTCHours())}:${p(w.getUTCMinutes())} WIB`;
};
// Logika masa aktif disamakan dengan bot cmd_saldo: paket menang; inactive -> tenggang; expired -> "-".
const masaOf = (u) => {
  const label = u.payg_state === "inactive" ? "Masa Tenggang" : "Masa Aktif";
  if (u.pkg_expires) return { label, value: fmtWIB(u.pkg_expires), source: "paket", state: u.payg_state };
  // Belum pernah top-up: tidak punya masa aktif (jangan tampil "—" atau tanggal karangan).
  if (u.payg_state === "disabled") return { label, value: "Belum Aktif", source: "payg", state: u.payg_state };
  if (u.payg_state === "expired") return { label, value: "-", source: "payg", state: u.payg_state };
  const d = u.payg_state === "inactive" ? u.grace_until : u.active_until;
  return { label, value: d ? fmtWIB(d) : "-", source: "payg", state: u.payg_state };
};
const keyOut = (k) => {
  const total = Number(k.quota_total || 0), used = Number(k.quota_used || 0), left = Math.max(0, total - used);
  const exp = k.grant_expires || k.expires_at;
  return {
    suffix: k.suffix, label: k.label || "", source: k.source || "bot",
    createdAt: k.created_at ? k.created_at.toISOString().slice(0, 10) : null,
    lastUsedAt: k.last_used_at ? k.last_used_at.toISOString() : null,
    packageName: k.grant_name || k.package_name || null,
    models: Array.isArray(k.grant_models) ? k.grant_models : [],
    quotaTotal: total, quotaUsed: used, remaining: left,
    percent: total ? Math.round(left * 100 / total) : 0,
    expiresAt: exp && exp.toISOString ? exp.toISOString() : null,
  };
};
const memberData = (s) => {
  const keys = s.keys.map(keyOut);
  return {
  metrics: s.metrics,
  payg: rp(s.user.payg_micro),
  username: s.user.telegram_username || null,
  packageBalance: rp(s.user.pkg_micro),
  packageExpires: s.user.pkg_expires ? s.user.pkg_expires.toISOString().slice(0, 10) : null,
  masa: masaOf(s.user),
  packages: s.packages.map((p) => { const total = Number(p.quota_total), used = Number(p.quota_used), left = Math.max(0, total - used); return { name: p.package_name, models: Array.isArray(p.models) ? p.models : [], quotaTotal: total, quotaUsed: used, remaining: left, percent: total ? Math.round(left * 100 / total) : 0, expiresAt: p.expires_at ? p.expires_at.toISOString() : null }; }),
  catalog: (s.catalog || []).map((p) => ({ name: p.name, tokens: Number(p.tokens), priceIdr: Number(p.price_idr), activeDays: Number(p.active_days), models: Array.isArray(p.models) ? p.models : [] })),
  lastUsed: s.user.last_used_at ? s.user.last_used_at.toISOString().slice(0, 10) : null,
  keys,
  regularKey: keys.find((k) => k.source !== "paket") || null,
  paketKey: keys.find((k) => k.source === "paket") || null,
  prices: s.prices.map((p) => ({ combo: p.combo, input: p.input_micro, output: p.output_micro, maxInput: p.context_length, maxOutput: p.max_completion_tokens, availability: p.availability || "dijual" })),
  tokens7d: s.charts.day.reduce((n, r) => n + Number(r.tokens), 0),
  tokens30d: s.charts.day30.reduce((n, r) => n + Number(r.tokens), 0),
  chart7d: (() => {
    const totals = new Map(s.charts.day.map((r) => [r.bucket.toISOString().slice(0, 10), Number(r.tokens)]));
    const today = new Date(); today.setUTCHours(0, 0, 0, 0);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(today); d.setUTCDate(today.getUTCDate() - 6 + i);
      const key = d.toISOString().slice(0, 10);
      return { bucket: key, tokens: totals.get(key) ?? 0 };
    });
  })(),
  chart30d: (() => {
    const totals = new Map(s.charts.day30.map((r) => [r.bucket.toISOString().slice(0, 10), Number(r.tokens)]));
    const today = new Date(); today.setUTCHours(0, 0, 0, 0);
    return Array.from({ length: 30 }, (_, i) => {
      const d = new Date(today); d.setUTCDate(today.getUTCDate() - 29 + i);
      const key = d.toISOString().slice(0, 10);
      return { bucket: key, tokens: totals.get(key) ?? 0 };
    });
  })(),
  };
};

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

const server = http.createServer(async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.tailwindcss.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com data:; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  try {
    if (req.url === "/favicon.svg") {
      res.setHeader("Content-Type", "image/svg+xml");
      return res.end(readFileSync("/root/handzrouter/public/favicon.svg"));
    }
    if (req.url.startsWith("/member") && (req.method === "GET" || req.method === "HEAD")) {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      const view = new URL(req.url, "http://member.local").searchParams.get("view") || "dashboard";
      const html = view === "landing" ? await renderLanding() : renderShell(view);
      return req.method === "HEAD" ? res.end() : res.end(html);
    }
    if (req.url === "/api/member/data" && req.method === "POST") {
      res.setHeader("Content-Type", "application/json");
      let body = {};
      try { body = JSON.parse(await readBody(req)) || {}; } catch { body = {}; }
      const claim = claims(`Bearer ${body.token || req.headers["x-member-token"] || ""}`);
      if (!claim) return json(res, { error: { code: "FORBIDDEN", message: "tautan tidak berlaku" } }, 403);
      const [uid, exp, kind] = claim;
      if (isExpired(exp)) return json(res, { error: { code: "FORBIDDEN", message: "tautan kedaluwarsa" } }, 403);
      if (body.live === true) {
        return json(res, { ok: true, expires: exp, history: await usageHistory(uid) });
      }
      const snap = await snapshot(uid);
      if (!snap) return json(res, { error: { code: "UNKNOWN_USER", message: "user tidak ada" } }, 403);
      const sess = kind === "m1" ? mintSession(uid) : null;
      const outExp = sess ? sess.exp : exp;
      const range = validRange(body.from, body.to);
      if (body.from !== undefined || body.to !== undefined) {
        if (!range) return json(res, { error: { code: "BAD_RANGE", message: "rentang 1-90 hari" } }, 400);
        const rows = await rangeSeries(uid, range);
        return json(res, { ok: true, ...(sess ? { session: sess.token, expires: outExp } : {}), html: chartBlock(rows, range.unit, "Per") });
      }
      return json(res, { ok: true, expires: outExp, ...(sess ? { session: sess.token } : {}), data: { ...memberData(snap), ...(body.view === "riwayat" ? { history: await usageHistory(uid) } : body.view === "transaksi" ? { transactions: await topupHistory(uid) } : body.view === "bansos" ? { bansos: await memberBansos(snap.tier, snap.prices, { userId: uid, paygMicro: snap.user.payg_micro, paygState: snap.user.payg_state }) } : body.view === "referral" ? { referral: await memberReferral(uid) } : {}) }, html: pageBlocks(snap) });
    }
    res.statusCode = 404;
    res.end("Tidak tersedia");
  } catch (e) { failJson(res, e); }
});
server.listen(port, "127.0.0.1");
