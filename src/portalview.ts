// The "Ring Portal" section of the side panel: the seal.army/portal API from the wallet, both directions.
// Into the ring: a coin on another chain (ZEC, BTC, ETH and the EVM chains, Tron…) → a 1Click deposit address → private SOL / USDC
// in THIS wallet's private balance. Out of the ring: private SOL → any coin on 39 chains, paid from this wallet in one tap.
// The server builds the orders; the wallet only shows them, fills in its own ring code and (out) pays the exact amount.
import * as R from "./ring";

type Ctx = { $: (id: string) => HTMLElement; esc: (s: string) => string; note: (t: string, k?: string) => void; err: (e: any) => void; busyRun: (b: string, f: () => Promise<void>) => Promise<void>; ensureRing: () => Promise<void> };
const CHAIN: Record<string, string> = { eth: "Ethereum", base: "Base", arb: "Arbitrum", op: "Optimism", bsc: "BNB Chain", pol: "Polygon", avax: "Avalanche", sol: "Solana", btc: "Bitcoin", tron: "Tron", ton: "TON", near: "NEAR", sui: "Sui", xrp: "XRP", doge: "Dogecoin", ltc: "Litecoin", bch: "Bitcoin Cash", zec: "Zcash", gnosis: "Gnosis", bera: "Berachain", stellar: "Stellar", cardano: "Cardano", aptos: "Aptos", starknet: "Starknet", monad: "Monad", hypercore: "Hyperliquid", dash: "Dash" };
const EVM = ["eth", "base", "arb", "op", "bsc", "pol", "avax", "gnosis", "bera", "monad", "scroll", "abs", "xlayer", "plasma", "hood", "adi"];
const TOP = ["ETH", "BTC", "ZEC", "USDC", "USDT", "SOL", "BNB", "TRX", "TON", "NEAR", "XRP", "DOGE"];
const LBL_IN: Record<string, string> = { check: "preparing the deposit address", await: "waiting for your deposit", swapping: "deposit seen: swapping", arrived: "swapped: entering the ring soon", depositing: "entering the ring", inring: "entering the ring", done: "done: in your private balance", returned: "refunded on your chain", invalid: "can't be done", expired: "expired", manual: "on hold: seal.army is on it", request: "request: waiting for approval" };
const LBL_OUT: Record<string, string> = { await: "waiting for payment", request: "request: waiting for approval", paid: "paid: sending soon", withdrawing: "leaving the ring", withdrawn: "leaving the ring", sent: "bridging", done: "done", refunded: "refunded privately", expired: "expired", manual: "on hold: seal.army is on it" };
const FINAL = ["done", "refunded", "expired", "returned", "invalid"];

let dir: "in" | "out" = "in", out: "SOL" | "USDC" = "SOL", tokens: any[] | null = null, poll = 0;
const api = async (path: string, body?: any) => {
  const r = await fetch(`${R.ORIGIN}${path}`, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {});
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `error ${r.status}`); return j;
};
const lastKey = "portal.last";
const getLast = () => { try { return localStorage.getItem(lastKey) } catch { return null } };
const setLast = (id: string | null) => { try { id ? localStorage.setItem(lastKey, id) : localStorage.removeItem(lastKey) } catch {} };

export async function portalView(c: Ctx) {
  const { $, esc, note, busyRun } = c;
  clearInterval(poll);
  $("view").innerHTML = `<div class="card" id="ptForm"><p class="tiny">Move between your private balance and 39 chains. Routed by NEAR Intents and Relay, on Helius Privacy Rings.</p>
      <div class="acts" id="ptDir"><button class="chip" data-dir="in">into the ring</button><button class="chip" data-dir="out">out of the ring</button></div>
      <div id="ptIn">
        <label>chain you send from<select id="ptIChain"></select></label><label>coin<select id="ptICoin"></select></label>
        <label>amount you send<input id="ptIAmt" inputmode="decimal" placeholder="0.01"></label>
        <p class="k">you get (private)</p><div class="acts" id="ptOut"><button class="chip" data-out="SOL">SOL</button><button class="chip" data-out="USDC">USDC</button></div>
        <label>refund address on that chain<input id="ptIRef" spellcheck="false" placeholder="your address on the chain you send from"></label>
        <p class="tiny">It arrives in this wallet's private balance.</p>
      </div>
      <div id="ptOutF" hidden>
        <label>you pay (private SOL)<input id="ptOAmt" inputmode="decimal" placeholder="0.5"></label>
        <label>chain<select id="ptOChain"></select></label><label>coin<select id="ptOCoin"></select></label>
        <label>your address on that chain<input id="ptORcpt" spellcheck="false" placeholder="where the coin goes"></label>
        <p class="tiny">Send to your own wallet: exchange addresses that need a memo or tag are not supported. Refunds come back to this wallet privately. USDC: use seal.army/portal.</p>
      </div>
      <div id="ptQ" class="tiny"></div>
      <button id="ptQuote" class="btn ghost">get quote</button><button id="ptGo" class="btn" disabled>create order</button></div>
    <div class="card" id="ptOrd" hidden></div>`;
  const sel = (id: string) => $(id) as HTMLSelectElement, inp = (id: string) => $(id) as HTMLInputElement;
  const paintDir = () => {
    document.querySelectorAll<HTMLElement>("[data-dir]").forEach(x => x.classList.toggle("on", x.dataset.dir === dir));
    document.querySelectorAll<HTMLElement>("[data-out]").forEach(x => x.classList.toggle("on", x.dataset.out === out));
    $("ptIn").hidden = dir !== "in"; $("ptOutF").hidden = dir !== "out"; clearQ();
  };
  // a stale error or quote goes as soon as anything changes
  const clearQ = () => { $("ptQ").innerHTML = ""; ($("ptGo") as HTMLButtonElement).disabled = true; note("") };
  document.querySelectorAll<HTMLButtonElement>("[data-dir]").forEach(b => (b.onclick = () => { dir = b.dataset.dir as any; paintDir() }));
  document.querySelectorAll<HTMLButtonElement>("[data-out]").forEach(b => (b.onclick = () => { out = b.dataset.out as any; paintDir() }));
  for (const id of ["ptIAmt", "ptIRef", "ptOAmt", "ptORcpt", "ptIChain", "ptICoin", "ptOChain", "ptOCoin"]) $(id).addEventListener("input", clearQ);
  const coins = (chainSel: string, coinSel: string) => {
    const list = tokens!.filter(t => t.chain === sel(chainSel).value).sort((a, b) => (TOP.indexOf(a.symbol) + 1 || 99) - (TOP.indexOf(b.symbol) + 1 || 99) || a.symbol.localeCompare(b.symbol));
    sel(coinSel).innerHTML = list.map(t => `<option value="${esc(t.id)}">${esc(t.symbol)}</option>`).join("");
  };
  const chains = (id: string, skipSol: boolean) => {
    const cs = [...new Set(tokens!.map(t => t.chain))].filter(x => !skipSol || x !== "sol").sort((a, b) => (CHAIN[a] || a).localeCompare(CHAIN[b] || b));
    sel(id).innerHTML = cs.map(x => `<option value="${esc(x)}">${esc(CHAIN[x] || x)}</option>`).join(""); sel(id).value = cs.includes("eth") ? "eth" : cs[0]!;
  };

  const show = (o: any) => {
    const box = $("ptOrd"); box.hidden = false; $("ptForm").hidden = !FINAL.includes(o.status) ? true : false;
    const isIn = o.dir === "in", st = (isIn ? LBL_IN : LBL_OUT)[o.status] || o.status, ch = isIn ? CHAIN[o.from.chain] || o.from.chain : CHAIN[o.to.chain] || o.to.chain;
    const kv = (k: string, v: string, cp = "") => `<div class="row"><small>${esc(k)}</small><b class="mono">${esc(v)}</b>${cp ? `<button class="chip" data-cp="${esc(cp)}">copy</button>` : ""}</div>`;
    let body = "";
    if (isIn) {
      if (o.status === "await" && o.depositAddress) body = `<p>Send exactly <b>${esc(o.send)} ${esc(o.from.symbol)}</b> on <b>${esc(ch)}</b> to:</p>
        ${kv("deposit address", o.depositAddress, o.depositAddress)}${o.depositMemo ? kv("memo / tag (required)", o.depositMemo, o.depositMemo) : ""}${kv("amount", o.send, o.send)}
        <p class="warn tiny">${EVM.includes(o.from.chain) ? `Send on ${esc(ch)} only. The same 0x address on another network is not watched: coins sent there are lost.` : `Send ${esc(o.from.symbol)} on ${esc(ch)} only.`}</p>
        <p class="tiny">One transfer, the exact amount, before ${esc(new Date(Date.parse(o.expiresAt) - 15 * 60e3).toLocaleTimeString())}. Less is refunded to your refund address.</p>`;
      body += kv("you get", `≈ ${o.receive} ${o.out} private`);
    } else {
      if (o.status === "await") body = `<p>Pay <b>${esc(o.pay)} ${esc(o.in)}</b> privately to portal.ring.</p>${o.in === "SOL" ? `<button class="btn act" id="ptPay">pay ${esc(o.pay)} SOL now, privately</button>` : `<p class="tiny">USDC orders: pay on seal.army/portal.</p>`}
        <p class="tiny">Before ${esc(new Date(o.expiresAt).toLocaleTimeString())}.</p>`;
      body += kv("you receive", `≈ ${(Number(o.estimate.amountOut) / 10 ** o.to.decimals).toLocaleString("en", { maximumFractionDigits: 6 })} ${o.to.symbol} on ${ch}`) + kv("to", o.recipient);
      for (const h of o.outTxs || []) body += kv("delivery tx", String(h));
    }
    box.innerHTML = `<h3>order ${esc(o.id)} · <span class="${o.status === "done" ? "ok" : ""}">${esc(st)}</span></h3>${body}${o.note && o.note !== "incomplete" ? `<p class="tiny">${esc(o.note)}</p>` : ""}
      <p class="tiny">Status updates by itself. Also at seal.army/portal/?o=${esc(o.id)}</p><button class="btn ghost" id="ptNew">new order</button>`;
    box.querySelectorAll<HTMLButtonElement>("[data-cp]").forEach(b => (b.onclick = () => { navigator.clipboard.writeText(b.dataset.cp!); b.textContent = "copied"; setTimeout(() => (b.textContent = "copy"), 1200) }));
    $("ptNew").onclick = () => { clearInterval(poll); setLast(null); box.hidden = true; $("ptForm").hidden = false; clearQ() };
    const pay = document.getElementById("ptPay"); if (pay) pay.onclick = () => busyRun("ptPay", async () => {
      await c.ensureRing();
      const info = await api("/api/portal/info"), fresh = await api(`/api/portal/order?id=${o.id}`);
      if (fresh.status !== "await") throw new Error(`this order is ${fresh.status}`);
      if (Date.parse(fresh.expiresAt) - Date.now() < 60e3) throw new Error("this order is about to expire: create a new one");
      await R.payPortal(info.code, BigInt(fresh.payUnits), t => note(t));
      note("paid privately ✓ the status updates by itself", "ok");
    });
    if (FINAL.includes(o.status)) { clearInterval(poll); setLast(null) }
  };
  const follow = (id: string) => {
    setLast(id); clearInterval(poll);
    poll = window.setInterval(async () => { if (!document.getElementById("ptOrd")) return clearInterval(poll); try { show(await api(`/api/portal/order?id=${id}`)) } catch {} }, 6000);
  };

  $("ptQuote").onclick = () => busyRun("ptQuote", async () => {
    clearQ();
    if (dir === "in") {
      await c.ensureRing();
      const f = { from: sel("ptICoin").value, amount: inp("ptIAmt").value.trim(), out, to: R.myCode(), refund: inp("ptIRef").value.trim() };
      if (!f.amount || !f.refund) throw new Error("enter the amount and a refund address on that chain");
      const q = await api("/api/portal/quote?dir=in", f);
      $("ptQ").innerHTML = `<p><b>≈ ${esc(q.receive)} ${esc(q.out)}</b> private, for ${esc(q.send)} ${esc(q.from.symbol)} on ${esc(CHAIN[q.from.chain] || q.from.chain)} (~$${esc(String(q.usd))}) · all costs included${q.seconds ? ` · ~${Math.max(1, Math.round(q.seconds / 60))} min` : ""}</p>${q.overCap ? "<p>Over $500: sent as a request for approval.</p>" : ""}`;
    } else {
      const f = { in: "SOL", amount: inp("ptOAmt").value.trim(), to: sel("ptOCoin").value, recipient: inp("ptORcpt").value.trim() };
      if (!f.amount || !f.recipient) throw new Error("enter an amount and your address");
      const q = await api("/api/portal/quote", f);
      $("ptQ").innerHTML = `<p><b>≈ ${esc(q.outUi.toLocaleString("en", { maximumFractionDigits: 6 }))} ${esc(q.to.symbol)}</b> on ${esc(CHAIN[q.to.chain] || q.to.chain)} for ${esc(q.amount)} SOL (~$${esc(String(q.usd))}) · all costs included · via ${q.provider === "relay" ? "Relay" : "NEAR Intents"}</p>${q.overCap ? "<p>Over $500: sent as a request for approval.</p>" : ""}`;
    }
    ($("ptGo") as HTMLButtonElement).disabled = false;
  });
  $("ptGo").onclick = () => busyRun("ptGo", async () => {
    ($("ptGo") as HTMLButtonElement).disabled = true;             // one order per quote; a failure needs a fresh quote
    await c.ensureRing();
    const o = dir === "in"
      ? await api("/api/portal/order?dir=in", { from: sel("ptICoin").value, amount: inp("ptIAmt").value.trim(), out, to: R.myCode(), refund: inp("ptIRef").value.trim() })
      : await api("/api/portal/order", { in: "SOL", amount: inp("ptOAmt").value.trim(), to: sel("ptOCoin").value, recipient: inp("ptORcpt").value.trim(), refund: R.myCode() });
    show(o); follow(o.id);
  });

  paintDir();
  try {
    tokens ??= (await api("/api/portal/tokens")).tokens;
    chains("ptIChain", true); coins("ptIChain", "ptICoin"); chains("ptOChain", false); coins("ptOChain", "ptOCoin");
    sel("ptIChain").onchange = () => { coins("ptIChain", "ptICoin"); inp("ptIRef").placeholder = `your address on ${CHAIN[sel("ptIChain").value] || sel("ptIChain").value}`; clearQ() };
    sel("ptOChain").onchange = () => { coins("ptOChain", "ptOCoin"); clearQ() };
  } catch (e) { c.err(e) }
  const last = getLast();
  if (last && /^[a-f0-9]{16}$/.test(last)) { try { const o = await api(`/api/portal/order?id=${last}`); if (!FINAL.includes(o.status)) { show(o); follow(o.id) } } catch {} }
}
