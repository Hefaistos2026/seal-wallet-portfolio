// The "Ops" section of the side panel (private test build).
import * as R from "./ring";
import { BUY_RESERVE, Ops, type OpsNote } from "./ops-core";
import { getOps, parseUnits, tokenMeta, units } from "./ops";

type Ctx = { $: (id: string) => HTMLElement; esc: (s: string) => string; note: (t: string, k?: string) => void; err: (e: any) => void; busyRun: (b: string, f: () => Promise<void>) => Promise<void>; ensureRing: () => Promise<void>; ask: (t: string) => Promise<boolean>; address: string };

let from: "private" | "ops" | "public" = "private", slip = "auto";
const FROM_NOTE: Record<string, string> = {
  private: "Private: the trade is not linked to you (your private wallet signs, your public wallet is not in it).",
  ops: "Most private: paid from SOL already in Ops (the program signs).",
  public: "⚠ From your PUBLIC wallet: the SOL first goes into your private balance (public deposit through seal.army, 0.001 SOL fee), then the buy runs. The deposit is visible on chain: an observer can link your wallet to this buy by timing and amount. For privacy, deposit earlier and buy from private SOL.",
};
/** slippage in bps from the chips / custom field ("auto" or a number) */
function slippage(): "auto" | number {
  const el = document.getElementById("slipCustom") as HTMLInputElement | null, v = el?.value.trim();
  if (v) { const n = Number(v); if (!(n > 0 && n <= 15)) throw new Error("custom slippage: a % between 0.01 and 15"); return Math.round(n * 100) }
  return slip === "auto" ? "auto" : Number(slip);
}

export async function opsView(c: Ctx) {
  const { $, esc, note, busyRun } = c;
  $("view").innerHTML = `<div class="card"><span class="k">Ops Balance</span><div id="oBal" class="tiny">…</div>
      <p class="tiny" id="oInfo"></p><button id="oRef" class="chip">refresh</button></div>
    <div class="card"><h3>buy a token</h3><label>token address (mint)<input id="bMint" spellcheck="false" placeholder="paste the token's address"></label><div id="bSafe" class="tiny"></div>
      <p class="k">pay from</p><div class="acts" id="bFromBox">${[["private", "private SOL"], ["ops", "Ops SOL"], ["public", "public SOL"]].map(([v, l]) => `<button class="chip${v === from ? " on" : ""}" data-from="${v}">${l}</button>`).join("")}</div>
      <p class="tiny" id="bFromNote"></p>
      <label>amount (SOL)<input id="bAmt" inputmode="decimal"></label><div class="acts"><button class="chip" data-pct="25">25%</button><button class="chip" data-pct="50">50%</button><button class="chip" data-pct="100">Max</button></div>
      <p class="k">slippage</p><div class="acts" id="slipBox">${[["auto", "auto"], ["50", "0.5%"], ["100", "1%"], ["300", "3%"], ["500", "5%"], ["1000", "10%"]].map(([v, l]) => `<button class="chip${v === slip ? " on" : ""}" data-slip="${v}">${l}</button>`).join("")}<input id="slipCustom" class="tiny" inputmode="decimal" placeholder="custom %" style="width:80px"></div>
      <button id="bGo" class="btn act">get quote &amp; buy</button><p class="tiny">0.1% fee. The swap runs on Jupiter through the shared seal.army account: not linked to you. Proofs are made on this device.</p></div>
    <div class="card"><h3>sell / withdraw</h3><div id="oRows" class="tiny">…</div></div>`;
  let notes: OpsNote[] = [];
  const paint = async () => {
    const o = await getOps();
    notes = await o.notes();
    const tot = [...Ops.totals(notes)];
    const rows = await Promise.all(tot.map(async ([m, a]) => ({ m, a, t: await tokenMeta(m) })));
    const px = rows.length ? await R.usdPrices(rows.map(r => r.m)) : {};
    const val = (r: (typeof rows)[number]) => R.usdOf(r.a, r.m === "SOL" ? 9 : r.t.decimals, px[r.m]);
    const known = rows.map(val).filter((x): x is number => x != null), total = known.length ? R.fmtUsd(known.reduce((a, b) => a + b, 0)) : "";
    const icon = (t: { image: string; label: string }) => t.image ? `<img src="${esc(t.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<img alt="">`;
    $("oBal").innerHTML = rows.length ? rows.map(r => `<div class="otok">${icon(r.t)}<b>${esc(units(r.a, r.t.decimals))}</b> ${esc(r.t.label)}${val(r) != null ? ` <i class="usd">${esc(R.fmtUsd(val(r)))}</i>` : ""}</div>`).join("") + (total && rows.length > 1 ? `<p class="tiny">total ≈ ${esc(total)}</p>` : "") : "empty: buy a token below";
    $("oRows").innerHTML = rows.length ? rows.map(r => r.m === "SOL"
      ? `<div class="sub-card"><b>${esc(units(r.a, 9))} SOL</b><button class="chip act" data-priv="SOL">→ private balance</button><label>or to a public address<input id="pubTo" spellcheck="false" value="${esc(c.address)}"></label><button class="chip act" data-pub="SOL">→ public</button></div>`
      : `<div class="sub-card"><div class="otok">${icon(r.t)}<b>${esc(units(r.a, r.t.decimals))} ${esc(r.t.label)}</b></div> <span class="mono">${esc(r.m.slice(0, 6))}…</span><div class="acts">${[25, 50, 100].map(p => `<button class="chip act" data-sell="${esc(r.m)}" data-p="${p}">sell ${p === 100 ? "all" : p + "%"}</button>`).join("")}</div><button class="chip act" data-priv="${esc(r.m)}">→ private balance</button></div>`).join("") : "nothing yet";
    try { const i = await o.info(); $("oInfo").textContent = `limits: ${R.sol(BigInt(i.cap_per_trade))} SOL per trade · ${R.sol(BigInt(i.used_24h))} / ${R.sol(BigInt(i.cap_24h))} SOL used in 24 h${i.buys_paused ? " · BUYS PAUSED" : ""}` } catch { /* relayer down: balance still shows */ }
    wire();
  };
  const largestKey = (mint: string) => {
    const by = new Map<number, OpsNote[]>(); for (const n of notes) if (n.mint === mint) by.set(n.index, [...(by.get(n.index) || []), n]);
    return [...by.values()].map(g => g.slice(0, 2)).sort((a, b) => (sumN(b) > sumN(a) ? 1 : -1))[0] || [];
  };
  const sumN = (g: OpsNote[]) => g.reduce((s, n) => s + n.amount, 0n);
/** all notes of a token grouped by Ops key, max 2 per group (one private move each) */
const groupsOf = (list: OpsNote[], mint: string) => { const by = new Map<number, OpsNote[]>(); for (const n of list) if (n.mint === mint) by.set(n.index, [...(by.get(n.index) || []), n]); return [...by.values()].flatMap(g => { const out: OpsNote[][] = []; for (let i = 0; i < g.length; i += 2) out.push(g.slice(i, i + 2)); return out }) };
  const confirmQuote = async (q: any) => {
    const t = await tokenMeta(q.mint), buy = q.side === "buy";
    return c.ask(`${buy ? "BUY" : "SELL"} ${buy ? R.sol(BigInt(q.amount_in)) + " SOL of " + t.label : units(BigInt(q.amount_in), t.decimals) + " " + t.label}
 you get ~${buy ? units(BigInt(q.out_amount), t.decimals) + " " + t.label : R.sol(BigInt(q.out_amount)) + " SOL"} (at least ${buy ? units(BigInt(q.min_out), t.decimals) : R.sol(BigInt(q.min_out))})
 slippage ${(q.slippage_bps / 100).toFixed(2)}%${q.slippage_auto ? " (auto)" : ""} · route ${q.route.join(" › ")} · price impact ${(Number(q.price_impact_pct) * 100).toFixed(2)}%
 fee ${R.sol(BigInt(q.protocol_fee))} SOL (0.1%) + network ${R.sol(BigInt(q.relayer_fee) - BigInt(q.first_trade_fee))} SOL${BigInt(q.first_trade_fee) > 0n ? ` + first trade of this token in Ops ${R.sol(BigInt(q.first_trade_fee))} SOL (one-time setup)` : ""}
${q.prepaid_private_move ? "\n includes 0.000025 SOL for moving the change to your private balance" : ""}
 valid ~2 minutes`);
  };
  const wire = () => {
    document.querySelectorAll<HTMLButtonElement>("[data-sell]").forEach(b => (b.onclick = () => busyRun("", async () => {
      const mint = b.dataset.sell!, p = BigInt(b.dataset.p!), g = largestKey(mint), amt = sumN(g) * p / 100n;
      const sig = await (await getOps()).swap({ side: "sell", mint, amount: amt, slippage: slippage(), from: "ops", confirm: confirmQuote, note: t => note(t) });
      note(`sold ✓ ${sig.slice(0, 10)}…`, "ok"); await paint();
    })));
    document.querySelectorAll<HTMLButtonElement>("[data-priv]").forEach(b => (b.onclick = () => busyRun("", async () => {
      const gs = groupsOf(notes, b.dataset.priv!); if (!gs.length) throw new Error("nothing to move");
      const total = gs.reduce((s, g) => s + sumN(g), 0n);
      if (!(await c.ask(`move ${b.dataset.priv === "SOL" ? R.sol(total) + " SOL" : "all of this token"} from Ops to your private balance? Fully private, free${gs.length > 1 ? ` (${gs.length} private moves, one per Ops note)` : ""}.`))) return;
      for (let i = 0; i < gs.length; i++) { note(`moving ${i + 1}/${gs.length}…`); await (await getOps()).toPrivate(gs[i], t => note(`${i + 1}/${gs.length}: ${t}`)) }
      note("moved to your private balance ✓", "ok"); await paint();
    })));
    document.querySelectorAll<HTMLButtonElement>("[data-pub]").forEach(b => (b.onclick = () => busyRun("", async () => {
      const gs = groupsOf(notes, "SOL"), to = ($("pubTo") as HTMLInputElement).value.trim(); if (!gs.length) throw new Error("no Ops SOL");
      const total = gs.reduce((s, g) => s + sumN(g), 0n);
      if (!(await c.ask(`send ${R.sol(total)} SOL from Ops to the PUBLIC address ${to}? Visible on chain: the amounts and this address${gs.length > 1 ? ` (${gs.length} transfers)` : ""}. The network fee comes off each.`))) return;
      for (let i = 0; i < gs.length; i++) { note(`sending ${i + 1}/${gs.length}…`); await (await getOps()).toPublic(gs[i], to, t => note(`${i + 1}/${gs.length}: ${t}`)) }
      note("sent ✓", "ok"); await paint();
    })));
  };
  document.querySelectorAll<HTMLButtonElement>("[data-pct]").forEach(b => (b.onclick = async () => {
    try {
      const pct = BigInt(b.dataset.pct!);
      const have = from === "private" ? await R.privateBalance() : from === "public" ? BigInt(await R.conn.getBalance(new (await import("@solana/web3.js")).PublicKey(c.address))) - 5_000_000n : sumN(largestKey("SOL"));
      // keep the fee (0.1%), the network fee and, on Max, the small reserve for launchpad account rent
      let v = have * pct / 100n; if (pct === 100n) v = have - BUY_RESERVE - 30_000n; v = v * 1000n / 1001n;
      ($("bAmt") as HTMLInputElement).value = v > 0n ? (Number(v) / 1e9).toFixed(6) : "0";
    } catch (e) { c.err(e) }
  }));
  $("oRef").onclick = () => busyRun("oRef", paint);
  // the auto-move setting, off by default, remembered on this device
  const fn = document.getElementById("bFromNote"); if (fn) fn.textContent = FROM_NOTE[from];
  document.querySelectorAll<HTMLButtonElement>("[data-from]").forEach(b => (b.onclick = () => {
    from = b.dataset.from as any; document.querySelectorAll("[data-from]").forEach(x => x.classList.toggle("on", x === b));
    const n = document.getElementById("bFromNote"); if (n) n.textContent = FROM_NOTE[from];
  }));
  document.querySelectorAll<HTMLButtonElement>("[data-slip]").forEach(b => (b.onclick = () => {
    slip = b.dataset.slip!; (document.getElementById("slipCustom") as HTMLInputElement).value = "";
    document.querySelectorAll("[data-slip]").forEach(x => x.classList.toggle("on", x === b));
  }));
  // safety badge for the pasted token: CoinGecko facts turned into flags by seal.army's rules (only the mint is sent)
  let safe: { mint: string; level: string } | null = null;
  const checkSafety = async () => {
    const m = ($("bMint") as HTMLInputElement).value.trim(), el = $("bSafe");
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(m)) { el.innerHTML = ""; safe = null; return }
    if (safe?.mint === m) return;
    el.textContent = "checking the token…";
    try {
      const d = await (await fetch(`${R.ORIGIN}/api/term/safety?mint=${m}`)).json();
      if (($("bMint") as HTMLInputElement).value.trim() !== m || !d?.level) { if (!d?.level) el.textContent = ""; return }
      safe = { mint: m, level: d.level };
      const head = d.level === "ok" ? `<b class="okc">✓ no red flags</b>` : d.level === "caution" ? `<b class="warnc">⚠ caution</b>` : `<b class="bad">⛔ risky</b>`;
      el.innerHTML = `<p class="sfb">${head}${d.facts?.symbol ? ` · $${esc(d.facts.symbol)}` : ""}</p>${(d.flags || []).map((f: any) => `<p>${f.level === "risk" ? "⛔" : f.level === "caution" ? "⚠" : "·"} ${esc(f.text)}</p>`).join("")}<p class="sfs">CoinGecko data · seal.army's own checks · not advice</p>`;
    } catch { el.textContent = "" }
  };
  ($("bMint") as HTMLInputElement).addEventListener("input", () => void checkSafety());
  $("bGo").onclick = () => busyRun("bGo", async () => {
    const mint = ($("bMint") as HTMLInputElement).value.trim();
    if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) { await checkSafety(); if (safe?.mint === mint && safe.level === "risk" && !(await c.ask("This token has red flags (see the safety check under the address). Buy anyway?"))) return }
    const amt = parseUnits(($("bAmt") as HTMLInputElement).value, 9), sl = slippage();
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) throw new Error("paste the token's mint address");
    const o = await getOps();
    if (from === "public") {
      // public SOL: a quote first (so nothing moves for a token Ops refuses), then the deposit, then the buy from private SOL
      const q = await o.quote("buy", mint, amt, sl);
      const need = amt + BigInt(q.protocol_fee) + BigInt(q.relayer_fee) + 10_000_000n; // + room for price moves and launchpad rent, stays private
      if (!(await c.ask(`Step 1 of 2: deposit ${R.sol(need)} SOL from your PUBLIC wallet into your private balance (0.001 SOL fee, visible on chain). Step 2: the buy, from private SOL. Whatever isn't used stays in your private balance.`))) return;
      const got = await R.deposit(need, t => note(t));
      note(`deposited ${R.sol(got)} SOL privately, now the buy…`);
    }
    const autoPrivate = true; // the SOL change always goes to the private balance (one balance, its fee is in the buy)
    const buy = () => o.swap({ side: "buy", mint, amount: amt, slippage: sl, from: from === "public" ? "private" : from, confirm: confirmQuote, note: t => note(t), autoPrivate });
    let sig: string;
    try { sig = await buy() }
    catch (e: any) {
      if (e?.code !== "OPS_CONSOLIDATE") throw e;
      await R.consolidate(BigInt(e.need), t => note(t));
      note("notes combined, waiting for them to show up…");
      for (let i = 0; ; i++) {
        await new Promise(x => setTimeout(x, 4000));
        try { sig = await buy(); break } catch (e2: any) { if (e2?.code !== "OPS_CONSOLIDATE" || i >= 8) throw e2 }
      }
    }
    note(`bought ✓ ${sig.slice(0, 10)}…`, "ok"); await paint();
  });
  try { await c.ensureRing(); note("reading your Ops Balance…"); await paint(); note("") } catch (e) { c.err(e) }
}
