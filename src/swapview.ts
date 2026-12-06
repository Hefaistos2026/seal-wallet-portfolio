// The "private swap" section of the side panel: SOL <-> each pool token (USDC, ARMY, …) with the seal.army makers inside
// the Privacy Rings. Each token is its own pool (its own maker, never sharing SOL); the pair list comes from the server
// (/api/rfq/pools), so a new pool shows up here without a new release.
// Same core as the Ops Terminal (pswap-core.ts): proofs on this device, the maker co-signs last, no public swap.
import { PrivateSwap, SOL_MINT, assetName as nm, decimals as dec, digits, fmt, held, loadPools, type Balances, type Quote } from "./pswap-core";
import { ORIGIN, onRingSeed } from "./ring";

type Ctx = { $: (id: string) => HTMLElement; esc: (s: string) => string; note: (t: string, k?: string) => void; err: (e: any) => void; busyRun: (b: string, f: () => Promise<void>) => Promise<void>; ensureRing: () => Promise<void> };

// one PrivateSwap per pool, from the server's list (loaded once per panel session)
let pools: PrivateSwap[] | null = null;
let seed: Uint8Array | null = null, opened = new Set<PrivateSwap>();
onRingSeed(s => { seed?.fill(0); seed = s.slice(); opened = new Set(); for (const p of pools ?? []) p.close() });
async function ready(p: PrivateSwap) {
  if (!seed) throw new Error("open your private wallet first");
  if (!opened.has(p)) { await p.open(seed); opened.add(p) }
}
let side: "buy" | "sell" = "buy", pool = 0;
// the rate as "1 SOL ≈ …", with the token's display digits (2 for USDC, whole tokens for ARMY)
const per = (v: number, tok: string) => v.toLocaleString("en", { maximumFractionDigits: digits(tok) });

// the confirm card: one short line per fact, live countdown (styles: .psm in panel.css)
function confirmSwap(esc: Ctx["esc"], q: Quote, title = "confirm private swap"): Promise<boolean> {
  const solIn = q.takerAsset === SOL_MINT ? BigInt(q.takerIn) - BigInt(q.networkFee) : BigInt(q.makerOut) + BigInt(q.networkFee);
  const tok = q.takerAsset === SOL_MINT ? q.makerAsset : q.takerAsset;
  const amt = Number(q.takerAsset === tok ? q.takerIn : q.makerOut) / 10 ** dec(tok), rate = amt / (Number(solIn) / 1e9);
  const row = (k: string, v: string, h = "") => `<div class="psr"><span>${k}</span><b>${esc(v)}</b>${h ? `<i>${h}</i>` : ""}</div>`;
  const m = document.createElement("div"); m.className = "modal psm";
  m.innerHTML = `<div class="card"><h2>${esc(title)}</h2>
    <div class="psflow"><div><small>you pay</small><b>${esc(fmt(q.takerAsset, q.takerIn) + " " + nm(q.takerAsset))}</b><em>from your private balance</em></div><span class="psarrow">→</span><div><small>you get</small><b class="ok">${esc(fmt(q.makerAsset, q.makerOut) + " " + nm(q.makerAsset))}</b><em>into your private balance</em></div></div>
    ${row("rate", `1 SOL = ${per(rate, tok)} ${nm(tok)}`, `includes the ${q.spreadBps / 100}% spread`)}
    ${row("network fee", `${fmt(SOL_MINT, q.networkFee)} SOL`, "already in the quote · seal.army pays the network")}
    ${row("public SOL needed", "none")}
    ${row("on chain", "one private Privacy Rings transfer", "no amounts, no tokens, no swap visible")}
    ${row("counterparty", `seal.army maker${nm(tok) === "USDC" ? "" : ` (${nm(tok)} pool)`}`, "signs last, only if it pays exactly this")}
    ${row("pre-check", "✓ goes through", "built, proved and signed on your device and simulated; only the maker's signature is missing")}
    <p class="psexp">quote valid <b data-k="t"></b></p>
    <button class="btn" data-k="yes">swap privately</button><button class="btn ghost" data-k="no">cancel</button></div>`;
  document.body.append(m);
  return new Promise(ok => {
    const t = m.querySelector<HTMLElement>("[data-k=t]")!;
    const tick = () => { const s = Math.round((q.expiresAt - Date.now()) / 1000); t.textContent = s > 0 ? `${s} s` : "expired: a fresh quote is fetched" };
    tick(); const iv = window.setInterval(tick, 500);
    const done = (v: boolean) => { clearInterval(iv); m.remove(); ok(v) };
    m.querySelector<HTMLButtonElement>("[data-k=yes]")!.onclick = () => done(true);
    m.querySelector<HTMLButtonElement>("[data-k=no]")!.onclick = () => done(false);
  });
}

export async function swapView(c: Ctx) {
  const { $, esc, note, busyRun } = c;
  $("view").innerHTML = `<div class="card"><h2>private swap</h2>
      <p class="tiny">SOL ⇄ USDC and more tokens inside the Privacy Rings with the seal.army maker: one private transfer, no swap on chain. Amounts, tokens and the trade stay hidden. You need no public SOL.</p>
      <div class="acts" id="psPool" hidden></div>
      <div class="acts" id="psSide"><button class="chip" data-side="buy"></button><button class="chip" data-side="sell"></button></div>
      <label id="psLbl">amount</label><input id="psAmt" inputmode="decimal" placeholder="0.0">
      <div class="acts"><button class="chip" id="psMax">max</button></div>
      <p class="tiny" id="psHave">…</p><p class="tiny" id="psPx"></p>
      <button id="psGo" class="btn act">swap privately</button></div>`;
  let bal: Balances | null = null, pair: any = null;
  pools ??= (await loadPools(ORIGIN)).map(p => new PrivateSwap(ORIGIN, p));
  if (pool >= pools.length) pool = 0;
  const all = pools, ps = () => all[pool]!;
  const box = $("psPool"); box.hidden = false; box.style.display = all.length < 2 ? "none" : "";
  all.forEach((p, i) => { const b = document.createElement("button"); b.className = "chip"; b.dataset.pool = String(i); b.textContent = `SOL ⇄ ${nm(p.token)}`; box.append(b) });
  const paint = () => {
    const T = ps().token, from = side === "buy" ? SOL_MINT : T, to = side === "buy" ? T : SOL_MINT;
    $("psLbl").textContent = `you pay (${nm(from)})`;
    document.querySelectorAll<HTMLElement>("[data-side]").forEach(x => { x.classList.toggle("on", x.dataset.side === side); x.textContent = x.dataset.side === "buy" ? `SOL → ${nm(T)}` : `${nm(T)} → SOL` });
    document.querySelectorAll<HTMLElement>("[data-pool]").forEach(x => x.classList.toggle("on", x.dataset.pool === String(pool)));
    const one = bal ? PrivateSwap.largest(bal, from) : 0n, total = bal ? held(bal, from) : 0n;
    $("psHave").textContent = !bal ? "reading your private balance…" : `private ${nm(from)}: ${fmt(from, total)}${one < total ? ` (up to ${fmt(from, one)} per swap)` : ""} · private ${nm(to)}: ${fmt(to, held(bal, to))}`;
    const maxNow = !pair ? 0 : pair.maxBuyUsd !== undefined ? (side === "buy" ? pair.maxBuyUsd : pair.maxSellUsd)
      : side === "buy" ? Number(pair.maxBuyUsdc) / 1e6 : (Number(pair.maxSellSol) / 1e9) * pair.price;
    $("psPx").textContent = !pair ? "private swap unavailable right now" : !pair.live ? `paused: ${pair.why}` :
      side === "sell" && pair.sellOpen === false ? `selling ${nm(T)} opens once this pool holds enough SOL from buys · 1 SOL ≈ ${per(pair.price, T)} ${nm(T)}` :
      `1 SOL ≈ ${per(pair.price, T)} ${nm(T)} · ${pair.spreadBps / 100}% spread + ${fmt(SOL_MINT, pair.networkFee)} SOL network fee, in the quote · $${pair.minUsd}–$${Math.floor(Math.min(pair.maxUsd, maxNow))} per swap now`;
    $("psGo").textContent = `swap ${nm(from)} → ${nm(to)} privately`;
  };
  const refresh = async () => {
    const k = pool; await ready(all[k]!);
    let pr: any = null; try { pr = await all[k]!.info() } catch { pr = null }
    const b = await all[k]!.balances().catch(() => bal);
    if (k !== pool) return;                                                 // the pair changed meanwhile
    pair = pr; bal = b; paint();
  };
  document.querySelectorAll<HTMLButtonElement>("[data-pool]").forEach(b => (b.onclick = () => busyRun("", async () => {
    if (Number(b.dataset.pool) === pool) return;
    pool = Number(b.dataset.pool); pair = null; ($("psAmt") as HTMLInputElement).value = ""; paint(); await refresh();
  })));
  document.querySelectorAll<HTMLButtonElement>("[data-side]").forEach(b => (b.onclick = () => { side = b.dataset.side as any; ($("psAmt") as HTMLInputElement).value = ""; paint() }));
  $("psMax").onclick = () => busyRun("", async () => { await ready(ps()); bal = await ps().balances(); const from = side === "buy" ? SOL_MINT : ps().token; ($("psAmt") as HTMLInputElement).value = String(Number(PrivateSwap.largest(bal, from)) / 10 ** dec(from)); paint() });
  $("psGo").onclick = () => busyRun("psGo", async () => {
    await ready(ps());
    const sw = ps(), from = side === "buy" ? SOL_MINT : sw.token, v = ($("psAmt") as HTMLInputElement).value.trim();
    if (!new RegExp(`^\\d+(\\.\\d{1,${dec(from)}})?$`).test(v)) throw new Error("enter an amount like 0.5");
    const amount = Number(v), want = BigInt(Math.round(amount * 10 ** dec(from)));
    bal = await sw.balances();
    if (PrivateSwap.largest(bal, from) < want) throw new Error(`you need one private ${nm(from)} note of at least ${fmt(from, want)}: ${held(bal, from) >= want ? "your balance is split in smaller notes, try a smaller amount" : "not enough private " + nm(from)}`);
    note("asking the maker for a quote…");
    let q = await sw.quote(side, amount);
    let p = await sw.prepare(q, t => note(t));                       // built, proved, signed here and simulated: a failing swap stops now
    note("");
    if (!(await confirmSwap(esc, q))) { note(""); return }
    if (Date.now() > q.expiresAt - 3_000) {
      const q2 = await sw.quote(side, amount), p2 = await sw.prepare(q2, t => note(t));
      if (BigInt(q2.makerOut) < BigInt(q.makerOut) && !(await confirmSwap(esc, q2, "new quote (the last one expired)"))) { note(""); return }
      q = q2; p = p2;
    }
    const sig = await sw.send(p, t => note(t));
    note(`swapped privately ✓ received ${fmt(q.makerAsset, q.makerOut)} ${nm(q.makerAsset)} · ${sig ? sig.slice(0, 10) + "…" : "confirmed from your balance"}`, "ok");
    ($("psAmt") as HTMLInputElement).value = ""; await refresh();
  });
  paint();
  try { await c.ensureRing(); note("reading your private balance…"); await refresh(); note("") } catch (e) { c.err(e) }
}
