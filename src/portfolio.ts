// The "portfolio" section of the side panel (12-01, Long Tail hackathon): what this account holds, public and private,
// valued in USD with CoinGecko onchain data, plus a private P&L. Balances and history are read on this device with this
// wallet's keys; only token mints go out, and only to seal.army (/api/term/market, /api/term/daily), which asks CoinGecko.
// CoinGecko never sees the user's IP, address or amounts. The P&L is computed here and never leaves the browser.
import { SOL_MINT } from "@heliuslabs/spr";
import * as R from "./ring";

type Ctx = { $: (id: string) => HTMLElement; esc: (s: string) => string; note: (t: string, k?: string) => void; err: (e: any) => void; ensureRing: () => Promise<void>; address: string; rpc: string };
type Mk = { price: number | null; change24h: number | null; mcap: number | null; liquidity: number | null; volume24h: number | null };
type Info = { score: number | null; verified: boolean; holders: number | null; top10: number | null; mintAuthority: any; freezeAuthority: any; honeypot: any };
type Pos = { mint: string; symbol: string; name: string; image: string; decimals: number; pub: bigint; priv: bigint };

const WSOL = "So11111111111111111111111111111111111111112";
const px = (m: string) => (m === "SOL" || m === SOL_MINT ? WSOL : m);
async function market(mints: string[]): Promise<Record<string, Mk>> {
  const all = [...new Set(mints.map(px))], out: Record<string, Mk> = {};
  for (let i = 0; i < all.length; i += 30) { try { Object.assign(out, (await (await fetch(`${R.ORIGIN}/api/term/market?mints=${all.slice(i, i + 30).join(",")}`)).json()).tokens || {}) } catch {} }
  return out;
}
const dailyCache = new Map<string, Promise<[number, number][]>>();
const daily = (mint: string) => {
  const m = px(mint);
  if (!dailyCache.has(m)) dailyCache.set(m, fetch(`${R.ORIGIN}/api/term/daily?mint=${m}`).then(r => r.json()).then(j => (j.days || []) as [number, number][]).catch(() => []));
  return dailyCache.get(m)!;
};
// the close of the day a timestamp falls in (the nearest day we have, if the pool is younger or older than the data)
function priceOn(days: [number, number][], t: number) {
  if (!days.length) return null;
  const d = Math.floor(t / 86400) * 86400; let best = days[0];
  for (const x of days) { if (x[0] <= d) best = x; else break }
  return best[1];
}

const pct = (v: number | null) => v == null ? "" : `${v >= 0 ? "+" : ""}${v.toFixed(Math.abs(v) < 10 ? 1 : 0)}%`;
const usd = (v: number | null | undefined) => (v == null ? "—" : (v < 0 ? "−" : "") + R.fmtUsd(Math.abs(v)));
const big = (v: number | null) => v == null ? "—" : v >= 1e9 ? `$${(v / 1e9).toFixed(2)}B` : v >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `$${(v / 1e3).toFixed(1)}K` : `$${v.toFixed(0)}`;
// a 30-day line from the daily closes (inline SVG, no library)
function spark(days: [number, number][], up: boolean) {
  const d = days.slice(-30).map(x => x[1]); if (d.length < 2) return "";
  const lo = Math.min(...d), hi = Math.max(...d), w = 72, h = 22, k = hi > lo ? h / (hi - lo) : 0;
  const pts = d.map((v, i) => `${(i * w / (d.length - 1)).toFixed(1)},${(h - (v - lo) * k).toFixed(1)}`).join(" ");
  return `<svg class="pfsp" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="var(${up ? "--ok" : "--red"})" stroke-width="1.4"/></svg>`;
}

// average-cost P&L of the private balance, per token: every receipt (deposit, received, swap in) adds at the price of its
// day; every outflow (sent, withdrawn, swap out) realizes against the average cost. Prices: daily USD closes from CoinGecko.
type Pnl = { mint: string; symbol: string; decimals: number; qty: number; cost: number; realized: number; approx: boolean };
async function privatePnl(rows: R.HistRow[]) {
  const times = await R.slotTimes(rows.map(r => r.slot)), by = new Map<string, Pnl>();
  for (const r of [...rows].sort((a, b) => (a.slot < b.slot ? -1 : a.slot > b.slot ? 1 : 0))) {
    const t = times[String(r.slot)]; if (!t) continue;
    const days = await daily(r.mint), p = priceOn(days, t); if (p == null) continue;
    const e = by.get(r.mint) || { mint: r.mint, symbol: r.symbol, decimals: r.decimals, qty: 0, cost: 0, realized: 0, approx: false };
    if (days.length && t < days[0][0]) e.approx = true;
    const q = Number(r.amount + (r.kind === "sent" ? r.fee : 0n)) / 10 ** r.decimals;
    if (r.kind === "deposit" || r.kind === "received") { e.qty += q; e.cost += q * p }
    else { const avg = e.qty > 0 ? e.cost / e.qty : p, out = Math.min(q, e.qty); e.realized += out * (p - avg); e.cost -= out * avg; e.qty -= out }
    by.set(r.mint, e);
  }
  return [...by.values()];
}

export async function portfolioView(c: Ctx) {
  const { $, esc } = c;
  $("view").innerHTML = `<div class="card pfhead"><span class="k">total value</span><b id="pfTot" class="big">…</b><small id="pfChg" class="usd"></small>
      <div class="pfsplit"><span><i class="dot priv"></i>private <b id="pfPriv">…</b></span><span><i class="dot pub"></i>public <b id="pfPub">…</b></span></div>
      <div class="pfbar"><i id="pfBar"></i></div>
      <p class="tiny">Only you can see this. Balances are read on this device; prices come through seal.army, so no price service sees your address or holdings.</p></div>
    <div class="card"><h3>holdings</h3><ul id="pfList" class="list"><li class="tiny">reading your balances…</li></ul></div>
    <div class="card"><h3>private P&amp;L</h3><p class="tiny">From your private history (deposits, sends, private swaps), each receipt at the USD price of its day, average cost. Computed in this browser only.</p>
      <div id="pfPnl"><p class="tiny"><button id="pfPnlGo" class="btn small">calculate my P&amp;L</button></p></div></div>
    <div id="pfCard"></div>
    <p class="tiny pfsrc">Data provided by <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener">CoinGecko</a></p>`;

  // 1. balances: public (RPC) and private (ring), merged per token
  const pos = new Map<string, Pos>();
  const add = (mint: string, t: { symbol: string; name: string; image: string; decimals: number }, pub: bigint, priv: bigint) => {
    const e = pos.get(mint) || { mint, ...t, pub: 0n, priv: 0n }; e.pub += pub; e.priv += priv; if (!e.image && t.image) e.image = t.image; pos.set(mint, e);
  };
  const SOLT = { symbol: "SOL", name: "Solana", image: "", decimals: 9 };
  try {
    const [bal, pubT] = await Promise.all([
      fetch(c.rpc, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getBalance", params: [c.address, { commitment: "confirmed" }] }) }).then(r => r.json()),
      R.publicTokens(c.rpc).catch(() => [] as R.Tok[])]);
    add(WSOL, SOLT, BigInt(bal?.result?.value ?? 0), 0n);
    for (const t of pubT) add(t.mint, t, t.amount, 0n);
  } catch (e) { c.err(e) }
  try {
    await c.ensureRing();
    add(WSOL, SOLT, 0n, await R.privateBalance());
    for (const t of await R.privateTokens()) add(t.mint, t, 0n, t.amount);
  } catch (e) { c.err(e) }

  // 2. market facts (one call per 30 tokens) and totals
  const mk = await market([...pos.keys()]);
  const val = (p: Pos, raw: bigint) => { const m = mk[p.mint]; return m?.price != null ? (Number(raw) / 10 ** p.decimals) * m.price : null };
  const list = [...pos.values()].filter(p => p.pub + p.priv > 0n).map(p => ({ p, m: mk[p.mint], v: val(p, p.pub + p.priv), vPriv: val(p, p.priv), vPub: val(p, p.pub) }))
    .sort((a, b) => (b.v ?? -1) - (a.v ?? -1));
  const tot = list.reduce((x, r) => x + (r.v ?? 0), 0), priv = list.reduce((x, r) => x + (r.vPriv ?? 0), 0), pub = tot - priv;
  // the 24h change of the whole portfolio, value-weighted (tokens without a 24h change count as flat)
  const before = list.reduce((x, r) => x + (r.v != null ? r.v / (1 + (r.m?.change24h ?? 0) / 100) : 0), 0);
  const chg = before > 0 ? (tot / before - 1) * 100 : null;
  $("pfTot").textContent = R.fmtUsd(tot) || "$0.00";
  $("pfChg").innerHTML = chg == null ? "" : `<span class="${chg >= 0 ? "okc" : "bad"}">${esc(pct(chg))}</span> 24h · ${esc(usd(tot - before))}`;
  $("pfPriv").textContent = R.fmtUsd(priv) || "$0.00"; $("pfPub").textContent = R.fmtUsd(pub) || "$0.00";
  ($("pfBar") as HTMLElement).style.width = tot > 0 ? `${(priv / tot * 100).toFixed(1)}%` : "0";

  const amt = (raw: bigint, d: number) => R.tokAmount(raw, d);
  $("pfList").innerHTML = list.length ? list.map((r, i) => `<li class="pfrow" data-i="${i}">
      ${r.p.image ? `<img class="thumb" src="${esc(r.p.image)}" alt="">` : `<span class="thumb ph">${esc((r.p.symbol || "?").slice(0, 1))}</span>`}
      <b>${esc(r.p.symbol || r.p.mint.slice(0, 4))}<small class="sub">${r.p.priv ? `◈ ${esc(amt(r.p.priv, r.p.decimals))}` : ""}${r.p.priv && r.p.pub ? " · " : ""}${r.p.pub ? `◎ ${esc(amt(r.p.pub, r.p.decimals))}` : ""}</small></b>
      <span class="pfsp-slot" data-sp="${esc(r.p.mint)}"></span>
      <span class="pfv"><b>${esc(usd(r.v))}</b><small class="${(r.m?.change24h ?? 0) >= 0 ? "okc" : "bad"}">${esc(pct(r.m?.change24h ?? null))}</small></span></li>`).join("")
    : `<li class="tiny">nothing here yet: deposit SOL or receive tokens to see them.</li>`;
  // sparklines: the 8 largest holdings (daily closes, cached an hour on seal.army)
  for (const r of list.slice(0, 8)) daily(r.p.mint).then(d => { const el = document.querySelector(`[data-sp="${r.p.mint}"]`); if (el) el.innerHTML = spark(d, (r.m?.change24h ?? 0) >= 0) });
  // token card on tap: market facts from CoinGecko
  document.querySelectorAll<HTMLElement>(".pfrow").forEach(li => (li.onclick = () => {
    const r = list[Number(li.dataset.i)], m = r.m, f = (k: string, v: string) => `<div class="psr"><span>${k}</span><b>${esc(v)}</b></div>`;
    $("pfCard").innerHTML = `<div class="card"><h3>${esc(r.p.symbol)} <small class="tiny">${esc(r.p.name || "")}</small></h3>
      ${f("price", m?.price != null ? `$${m.price < 0.01 ? m.price.toPrecision(3) : m.price.toLocaleString("en", { maximumFractionDigits: 4 })}` : "—")}${f("24h", pct(m?.change24h ?? null) || "—")}
      ${f("market cap", big(m?.mcap ?? null))}${f("liquidity", big(m?.liquidity ?? null))}${f("24h volume", big(m?.volume24h ?? null))}
      ${f("your private", `${amt(r.p.priv, r.p.decimals)} · ${usd(r.vPriv)}`)}${f("your public", `${amt(r.p.pub, r.p.decimals)} · ${usd(r.vPub)}`)}
      <div id="pfInfo"><p class="tiny">checking the token…</p></div>
      <p class="tiny">${m?.liquidity != null && m.liquidity < 10_000 ? "⚠ low liquidity: large sells move the price a lot. " : ""}<a href="${R.ORIGIN}/ops/terminal/?t=${esc(r.p.mint)}" target="_blank" rel="noopener">chart &amp; trade in the Ops Terminal ↗</a></p></div>`;
    $("pfCard").scrollIntoView({ behavior: "smooth", block: "nearest" });
    // CoinGecko's token facts: trust score, holders and how concentrated they are, authorities, honeypot check
    if (r.p.mint === WSOL) { $("pfInfo").innerHTML = ""; return }
    fetch(`${R.ORIGIN}/api/term/tokinfo?mint=${r.p.mint}`).then(x => x.json()).then((i: Info) => {
      const yn = (v: any) => v === "yes" || v === true ? "⚠ yes" : v === "no" || v === false ? "✓ no" : "";
      const rows = [i.score != null ? f("CoinGecko score", `${Math.round(i.score)}/100${i.verified ? " · verified" : ""}`) : "", i.holders != null ? f("holders", i.holders.toLocaleString("en")) : "",
        i.top10 != null ? f("top 10 hold", `${i.top10.toFixed(1)}%${i.top10 > 50 ? " ⚠" : ""}`) : "", yn(i.mintAuthority) ? f("can mint more", yn(i.mintAuthority)) : "",
        yn(i.freezeAuthority) ? f("can freeze", yn(i.freezeAuthority)) : "", yn(i.honeypot) ? f("honeypot", yn(i.honeypot)) : ""].join("");
      const el = document.getElementById("pfInfo"); if (el) el.innerHTML = rows;
    }).catch(() => { const el = document.getElementById("pfInfo"); if (el) el.innerHTML = "" });
  }));

  // 3. private P&L, on request (it reads the whole private history)
  $("pfPnlGo").onclick = async () => {
    $("pfPnl").innerHTML = `<p class="tiny">reading your private history…</p>`;
    try {
      const rows = await R.history(), res = await privatePnl(rows);
      const now = (p: Pnl) => { const m = mk[p.mint] || mk[px(p.mint)]; return m?.price != null ? p.qty * m.price : null };
      const lines = res.filter(p => p.qty > 0 || p.realized !== 0).map(p => {
        const v = now(p), un = v != null ? v - p.cost : null, all = (un ?? 0) + p.realized, base = p.cost + Math.max(0, -p.realized);
        return { p, v, un, all, pc: p.cost > 0 && un != null ? (un / p.cost) * 100 : null, base };
      }).sort((a, b) => Math.abs(b.all) - Math.abs(a.all));
      const sum = lines.reduce((x, l) => x + l.all, 0);
      $("pfPnl").innerHTML = lines.length ? `<p class="pfpnl ${sum >= 0 ? "okc" : "bad"}">${esc(usd(sum))} <small class="tiny">total (unrealized + realized)</small></p>
        <ul class="list">${lines.map(l => `<li class="pfrow nohover"><b>${esc(l.p.symbol)}<small class="sub">cost ${esc(usd(l.p.cost))} · now ${esc(usd(l.v))}${l.p.approx ? " · ≈" : ""}</small></b>
          <span class="pfv"><b class="${l.all >= 0 ? "okc" : "bad"}">${esc(usd(l.all))}</b><small>${l.pc != null ? esc(pct(l.pc)) + " open" : ""}${l.p.realized ? ` · ${esc(usd(l.p.realized))} realized` : ""}</small></span></li>`).join("")}</ul>
        <button id="pfShare" class="btn ghost small">share card (no address, no amounts)</button>`
        : `<p class="tiny">no private history yet.</p>`;
      // the card gets percentages only: each token's share of the private value and its open P&L, plus the total P&L %
      const held = lines.filter(l => (l.v ?? 0) > 0), tv = held.reduce((x, l) => x + (l.v ?? 0), 0), tb = lines.reduce((x, l) => x + l.base, 0);
      const sh = document.getElementById("pfShare"); if (sh) sh.onclick = () => shareCard({
        total: tb > 0 ? (sum / tb) * 100 : null,
        rows: held.sort((a, b) => (b.v ?? 0) - (a.v ?? 0)).slice(0, 5).map(l => ({ s: l.p.symbol, share: tv > 0 ? ((l.v ?? 0) / tv) * 100 : 0, pc: l.pc })) });
    } catch (e) { c.err(e); $("pfPnl").innerHTML = `<p class="tiny">couldn't read your history, try again.</p>` }
  };
}

// a shareable image: symbols and percentages only (no address, no amounts, no USD values)
function shareCard(d: { total: number | null; rows: { s: string; share: number; pc: number | null }[] }) {
  const cv = document.createElement("canvas"); cv.width = 1200; cv.height = 630; const g = cv.getContext("2d")!;
  const C = ["#d9823b", "#9fc28a", "#747152", "#c8553d", "#8fb3c9"], pcs = (v: number | null) => (v == null ? "—" : `${v >= 0 ? "+" : ""}${v.toFixed(Math.abs(v) < 10 ? 1 : 0)}%`);
  g.fillStyle = "#070707"; g.fillRect(0, 0, 1200, 630);
  g.strokeStyle = "#ffffff08"; g.lineWidth = 1; for (let x = 0; x < 1200; x += 48) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 630); g.stroke() } for (let y = 0; y < 630; y += 48) { g.beginPath(); g.moveTo(0, y); g.lineTo(1200, y); g.stroke() }
  g.strokeStyle = "#2e2d24"; g.lineWidth = 4; g.strokeRect(24, 24, 1152, 582);
  g.fillStyle = "#8c8878"; g.font = "26px ui-monospace, Menlo, monospace"; g.fillText("my private portfolio · Seal Wallet", 72, 96);
  // headline: total private P&L
  g.fillStyle = "#8c8878"; g.font = "24px ui-monospace, Menlo, monospace"; g.fillText("private P&L", 72, 168);
  g.fillStyle = (d.total ?? 0) >= 0 ? "#9fc28a" : "#c8553d"; g.font = "800 112px system-ui, sans-serif"; g.fillText(pcs(d.total), 64, 274);
  // allocation bar: each token's share of the private value
  let x = 72; const W = 1056, rows = d.rows.length ? d.rows : [{ s: "—", share: 100, pc: null }];
  rows.forEach((r, i) => { const w = Math.max(6, (r.share / 100) * W); g.fillStyle = C[i % C.length]; g.fillRect(x, 320, Math.min(w, 72 + W - x), 18); x += w });
  // rows: symbol, share, open P&L
  rows.forEach((r, i) => {
    const y = 396 + i * 36; if (y > 560) return;
    g.fillStyle = C[i % C.length]; g.fillRect(72, y - 16, 14, 14);
    g.fillStyle = "#e6e0cd"; g.font = "600 28px system-ui, sans-serif"; g.fillText("$" + r.s, 100, y);
    g.fillStyle = "#8c8878"; g.font = "24px ui-monospace, Menlo, monospace"; g.fillText(`${r.share.toFixed(0)}% of the bag`, 360, y);
    g.fillStyle = (r.pc ?? 0) >= 0 ? "#9fc28a" : "#c8553d"; g.textAlign = "right"; g.font = "600 28px system-ui, sans-serif"; g.fillText(pcs(r.pc), 1128, y); g.textAlign = "left";
  });
  g.fillStyle = "#8c8878"; g.font = "22px ui-monospace, Menlo, monospace"; g.fillText("seal.army · private on Solana · prices by CoinGecko", 72, 586);
  cv.toBlob(b => { if (!b) return; const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "seal-portfolio.png"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000) });
}
