// The wallet UI (side panel). Milestone 1: create / import / unlock, address, SOL balance, settings (RPC, auto-lock, seed).
import { newMnemonic } from "./keys";
import * as R from "./ring";
import qrcode from "qrcode-generator";
import { opsView } from "./opsview";
import { swapView } from "./swapview";
import { portalView } from "./portalview";
import { portfolioView } from "./portfolio";

const $ = (id: string) => document.getElementById(id)!;
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const short = (a: string) => a.slice(0, 4) + "…" + a.slice(-4);
async function bg<T = any>(m: any): Promise<T> { const r = await chrome.runtime.sendMessage(m); if (r?.error) throw new Error(r.error); return r }
function screen(html: string) { $("app").innerHTML = html }
function err(e: any) { const el = document.getElementById("err"); if (el) el.textContent = String(e?.message || e) }

async function rpcCall(url: string, method: string, params: any[]) {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  const j = await r.json(); if (j.error) throw new Error(j.error.message || "rpc error"); return j.result;
}

async function render() {
  const s = await bg({ t: "state" });
  if (!s.hasVault) return welcome();
  if (!s.unlocked) return unlock(s);
  return home(s);
}

// first run (no wallet yet) and "add wallet" share these screens; adding asks for the existing password
let adding = false;
function welcome(add = false) {
  adding = add;
  screen(`<div class="card hero"><h1>${add ? "add a wallet" : "Seal Wallet"}</h1><p>${add ? "Another seed phrase or a private key in the same app, under the same password." : "A Solana wallet with private sends, .ring names, sealed auctions and an encrypted messenger."}</p>
    <button id="new" class="btn">create a new seed phrase</button><button id="imp" class="btn ghost">import a seed phrase</button><button id="impKey" class="btn ghost">import a private key</button>
    ${add ? `<button id="back" class="btn ghost">back</button>` : ""}</div>`);
  $("new").onclick = () => create(newMnemonic());
  $("imp").onclick = () => importSeed();
  $("impKey").onclick = () => importKey();
  if (add) $("back").onclick = () => render();
}
function passwordFields() {
  if (adding) return `<label>wallet name<input id="wname" maxlength="24" placeholder="e.g. Trading"></label><label>your Seal Wallet password<input id="pw" type="password" autocomplete="current-password"></label>`;
  return `<label>wallet name<input id="wname" maxlength="24" placeholder="Wallet 1"></label><label>password (at least 8 characters)<input id="pw" type="password" autocomplete="new-password"></label>
    <label>repeat password<input id="pw2" type="password" autocomplete="new-password"></label>`;
}
function readPassword() { const a = ($("pw") as HTMLInputElement).value; if (!adding && a !== ($("pw2") as HTMLInputElement).value) throw new Error("the passwords do not match"); return a }
const wname = () => ($("wname") as HTMLInputElement).value.trim();
const addCall = (m: any) => bg({ t: adding ? "addWallet" : "create", name: wname(), password: readPassword(), ...m });

function create(mnemonic: string) {
  const words = mnemonic.split(" ");
  screen(`<div class="card"><h2>your new seed phrase</h2><p class="warn">Write these 24 words down, in order, on paper. They are the only way to recover this wallet. Never share them: seal.army will never ask for them.</p>
    <ol class="words">${words.map(w => `<li>${esc(w)}</li>`).join("")}</ol>
    <label class="chk"><input id="ok" type="checkbox"> I wrote the words down and kept them safe</label>
    ${passwordFields()}<p id="err" class="err"></p><button id="go" class="btn">${adding ? "add wallet" : "create wallet"}</button><button id="back" class="btn ghost">back</button></div>`);
  $("back").onclick = () => welcome(adding);
  $("go").onclick = async () => {
    try { if (!($("ok") as HTMLInputElement).checked) throw new Error("confirm that you wrote the words down"); await addCall({ mnemonic, generated: true }); render() } catch (e) { err(e) }
  };
}
function importSeed() {
  screen(`<div class="card"><h2>import a seed phrase</h2><p>12 or 24 words, separated by spaces. A Phantom or Solflare seed works and shows the same addresses (and the same seal.army private wallets). Marked "imported".</p>
    <textarea id="seed" rows="4" spellcheck="false" autocomplete="off"></textarea>${passwordFields()}
    <p id="err" class="err"></p><button id="go" class="btn">import</button><button id="back" class="btn ghost">back</button></div>`);
  $("back").onclick = () => welcome(adding);
  $("go").onclick = async () => { try { await addCall({ mnemonic: ($("seed") as HTMLTextAreaElement).value, generated: false }); render() } catch (e) { err(e) } };
}
function importKey() {
  screen(`<div class="card"><h2>import a private key</h2><p>One address from a private key: base58 (Phantom / Solflare "export private key"), a [64 numbers] keypair file, or hex. Marked "imported"; it has no seed phrase, so it can't derive more addresses.</p>
    <textarea id="key" rows="3" spellcheck="false" autocomplete="off"></textarea>${passwordFields()}
    <p id="err" class="err"></p><button id="go" class="btn">import</button><button id="back" class="btn ghost">back</button></div>`);
  $("back").onclick = () => welcome(adding);
  $("go").onclick = async () => { try { await addCall({ kind: "key", key: ($("key") as HTMLTextAreaElement).value }); render() } catch (e) { err(e) } };
}

function unlock(s: any) {
  screen(`<div class="card hero"><h1>Seal Wallet</h1>${s.address ? `<p class="mono">${short(s.address)}</p>` : ""}
    <label>password<input id="pw" type="password" autocomplete="current-password" autofocus></label><p id="err" class="err"></p>
    <button id="go" class="btn">unlock</button></div>`);
  const go = async () => { try { $("go").setAttribute("disabled", ""); await bg({ t: "unlock", password: ($("pw") as HTMLInputElement).value }); render() } catch (e) { err(e); $("go").removeAttribute("disabled") } };
  $("go").onclick = go; $("pw").onkeydown = e => { if ((e as KeyboardEvent).key === "Enter") go() };
}

let tab = "wallet", ringOpen = false;
const hexs = (b: Uint8Array) => [...b].map(x => x.toString(16).padStart(2, "0")).join("");
const signer = async (msg: Uint8Array) => { const r = await bg({ t: "signMessage", hex: hexs(msg) }); return Uint8Array.from(r.signature.match(/../g).map((x: string) => parseInt(x, 16))) };
function ask(text: string): Promise<boolean> {
  return new Promise(ok => {
    const d = document.createElement("div"); d.className = "modal";
    d.innerHTML = `<div class="card"><p>${esc(text).replace(/\n/g, "<br>")}</p><button class="btn" id="askYes">confirm</button><button class="btn ghost" id="askNo">cancel</button></div>`;
    document.body.append(d);
    const done = (v: boolean) => { d.remove(); ok(v) };
    (d.querySelector("#askYes") as HTMLButtonElement).onclick = () => done(true); (d.querySelector("#askNo") as HTMLButtonElement).onclick = () => done(false);
  });
}
const PROGRAMS: Record<string, string> = { "11111111111111111111111111111111": "System Program (SOL transfer)", "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr": "Memo Program", "ring1GaLCuJnkUMVkX2JeZLTTX17wKsV4fZmPVzXANW": "Helius Privacy Rings", "ComputeBudget111111111111111111111111111111": "Compute Budget", "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA": "SPL Token", "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb": "Token-2022", "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL": "Associated Token Account" };
function reviewModal(r: R.Review): Promise<boolean> {
  return new Promise(ok => {
    const d = document.createElement("div"); d.className = "modal";
    const insp = r.messageB64 ? `https://explorer.solana.com/tx/inspector?message=${encodeURIComponent(r.messageB64)}` : "";
    d.innerHTML = `<div class="card review"><h2>review: ${esc(r.title)}</h2>
      <table>${r.lines.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="mono">${esc(v)}</td></tr>`).join("")}</table>
      ${r.text ? `<p class="k">message to sign</p><pre>${esc(r.text)}</pre>` : ""}
      ${r.programs?.length ? `<p class="k">programs called</p><ul>${r.programs.map(p => `<li><b>${esc(PROGRAMS[p] || "unknown program")}</b><br><span class="mono">${esc(p)}</span></li>`).join("")}</ul>` : ""}
      <details><summary>audit the raw ${r.txB64 ? "transaction" : r.programs ? "transaction message" : "message"}</summary>
        ${r.accounts?.length ? `<p class="k">accounts (${r.accounts.length})</p><ol class="mono acc">${r.accounts.map(a => `<li>${esc(a)}</li>`).join("")}</ol>` : ""}
        ${r.messageB64 ? `<p class="k">message (base64)</p><textarea readonly rows="4">${esc(r.messageB64)}</textarea><button class="btn small" data-copy="m">copy message</button>` : ""}
        ${r.txB64 ? `<p class="k">full transaction (base64)</p><textarea readonly rows="4">${esc(r.txB64)}</textarea><button class="btn small" data-copy="t">copy transaction</button>` : ""}
        ${insp && r.programs ? `<p class="tiny"><a href="${insp}" target="_blank" rel="noopener">open in Solana Explorer inspector ↗</a></p>` : ""}
      </details>
      <button class="btn" id="rvYes">${r.programs ? "sign and send" : "sign"}</button><button class="btn ghost" id="rvNo">cancel</button></div>`;
    document.body.append(d);
    d.querySelectorAll<HTMLButtonElement>("[data-copy]").forEach(b => (b.onclick = () => navigator.clipboard.writeText(b.dataset.copy === "m" ? r.messageB64! : r.txB64!).then(() => (b.textContent = "copied"))));
    const done = (v: boolean) => { d.remove(); ok(v) };
    (d.querySelector("#rvYes") as HTMLButtonElement).onclick = () => done(true); (d.querySelector("#rvNo") as HTMLButtonElement).onclick = () => done(false);
  });
}
R.setReview(reviewModal);
function note(t: string, kind = "") { const el = document.getElementById("note"); if (el) { el.textContent = t; el.className = "note " + kind } }
async function busyRun(btn: string, f: () => Promise<void>) {
  const b = document.getElementById(btn) as HTMLButtonElement | null; document.querySelectorAll<HTMLButtonElement>("button.act").forEach(x => (x.disabled = true));
  try { await f() } catch (e: any) { if (String(e?.message || e) === "locked") return void render(); note(String(e?.message || e), "bad") } finally { document.querySelectorAll<HTMLButtonElement>("button.act").forEach(x => (x.disabled = false)); void b }
}

const SECTIONS: [string, string, string][] = [["wallet", "wallet", "◎"], ["portfolio", "portfolio", "◔"], ["private", "private", "◈"], ["history", "history", "☰"], ["ops", "Ops (Token Buy)", "⇄"], ["swap", "private swap", "⇆"], ["portal", "Ring Portal", "⇋"], ["messages", "messages", "✉"], ["auctions", "auctions", "⚖"], ["names", ".ring names", "@"], ["settings", "settings", "⚙"]];
const curWallet = (s: any) => s.wallets.find((w: any) => w.id === s.active.w) || s.wallets[0];
const acctName = (w: any, i: number) => w.names?.[i] || (w.kind === "key" ? "Imported key" : `Account ${i + 1}`);
const impTag = (w: any) => w.imported ? `<em class="tag">imported</em>` : "";
async function home(s: any) {
  const sec = SECTIONS.find(x => x[0] === tab) || SECTIONS[0];
  screen(`<header class="top"><button id="menuBtn" class="icon" title="menu" aria-label="menu">☰</button><b class="brand">Seal Wallet</b>
      <button id="acctBtn" class="acct" title="wallets and accounts"><span>${esc(acctName(curWallet(s), s.active.i))}</span><small>${esc(curWallet(s).name)} · ${short(s.address)}</small><em id="ringBadge" class="rbadge" hidden></em><i>▾</i></button></header>
    <h2 class="sect">${sec[2]} ${esc(sec[1])}</h2>
    <section id="view"></section><p id="note" class="note"></p><p id="err" class="err"></p>
    <div id="menu" class="drawer" hidden><div class="dpanel">
      <p class="k">Seal Wallet</p>${SECTIONS.map(([k, l, i]) => `<button class="ditem${k === tab ? " on" : ""}" data-tab="${k}"><span>${i}</span>${esc(l)}</button>`).join("")}
      <hr><button class="ditem" id="launch"><span>↗</span>launch a token</button><button class="ditem" id="lock"><span>⏻</span>lock</button></div></div>
    <div id="accts" class="drop" hidden><div class="dpanel right">
      ${s.wallets.map((w: any) => `<p class="k wh">${esc(w.name)} ${impTag(w)}<small>${w.kind === "key" ? "private key" : "seed phrase"}</small></p>
        ${(w.accounts.length ? w.accounts : [""]).map((a: string, i: number) => { const on = w.id === s.active.w && i === s.active.i; return `<button class="ditem acc${on ? " on" : ""}" data-w="${esc(w.id)}" data-i="${i}"><span>${on ? "✓" : ""}</span><b>${esc(acctName(w, i))} ${w.imported ? `<em class="tag">imported</em>` : ""}</b><small>${short(a || "…")}</small></button>` }).join("")}
        ${w.kind === "seed" ? `<button class="ditem sm" data-add="${esc(w.id)}"><span>+</span>add account to ${esc(w.name)}</button>` : ""}`).join("<hr>")}
      <hr><button class="ditem" id="addWallet"><span>⊕</span>add wallet (new / import seed / import key)</button>
      <button class="ditem" id="copyAddr"><span>⧉</span>copy address</button><button class="ditem" id="renameAcct"><span>✎</span>rename this account</button><button class="ditem" id="renameWal"><span>✎</span>rename this wallet</button></div></div>`);
  const toggle = (id: string, on?: boolean) => { const el = $(id) as HTMLElement; el.hidden = on === undefined ? !el.hidden : !on };
  $("menuBtn").onclick = () => { toggle("accts", false); toggle("menu") };
  $("acctBtn").onclick = () => { toggle("menu", false); toggle("accts") };
  for (const id of ["menu", "accts"]) $(id).onclick = e => { if (e.target === $(id)) toggle(id, false) };
  document.querySelectorAll<HTMLButtonElement>("[data-tab]").forEach(b => (b.onclick = () => { tab = b.dataset.tab!; home(s) }));
  $("launch").onclick = () => chrome.tabs.create({ url: "https://seal.army/#/launch" });
  $("lock").onclick = async () => { await bg({ t: "lock" }); R.closeRing(); ringOpen = false; render() };
  $("copyAddr").onclick = () => navigator.clipboard.writeText(s.address).then(() => { toggle("accts", false); note("address copied", "ok") });
  const switched = async () => { R.closeRing(); ringOpen = false; await render() };
  document.querySelectorAll<HTMLButtonElement>(".ditem.acc[data-w]").forEach(b => (b.onclick = async () => { const w = b.dataset.w!, i = Number(b.dataset.i); if (w === s.active.w && i === s.active.i) return toggle("accts", false); try { await bg({ t: "switch", w, i }); await switched() } catch (e) { err(e) } }));
  document.querySelectorAll<HTMLButtonElement>("[data-add]").forEach(b => (b.onclick = async () => { try { await bg({ t: "addAccount", w: b.dataset.add }); await switched(); note("new account added and selected", "ok") } catch (e) { err(e) } }));
  $("addWallet").onclick = () => { R.closeRing(); ringOpen = false; welcome(true) };
  $("renameWal").onclick = () => {
    toggle("accts", false);
    $("view").insertAdjacentHTML("afterbegin", `<div class="card"><label>name for this wallet<input id="rwName" maxlength="24" value="${esc(curWallet(s).name)}"></label><button id="rwGo" class="btn small">save</button></div>`);
    $("rwGo").onclick = async () => { await bg({ t: "renameWallet", w: s.active.w, name: ($("rwName") as HTMLInputElement).value.trim() }); render() };
  };
  $("renameAcct").onclick = () => {
    toggle("accts", false);
    $("view").insertAdjacentHTML("afterbegin", `<div class="card" id="rnBox"><label>name for this account<input id="rnName" maxlength="24" value="${esc(acctName(curWallet(s), s.active.i))}"></label><button id="rnGo" class="btn small">save</button></div>`);
    $("rnGo").onclick = async () => { await bg({ t: "rename", w: s.active.w, i: s.active.i, name: ($("rnName") as HTMLInputElement).value.trim() }); render() };
  };
  cachedNames(s.address).then(paintRingBadge).catch(() => {});
  stopTimers();
  if (tab === "portfolio") return portfolioView({ $, esc, note, err, ensureRing: () => ensureRing(s), address: s.address, rpc: s.rpc });
  if (tab === "private") return privateView(s);
  if (tab === "history") return historyView(s);
  if (tab === "ops") return opsView({ $, esc, note, err, busyRun, ask, ensureRing: () => ensureRing(s), address: s.address });
  if (tab === "swap") return swapView({ $, esc, note, err, busyRun, ensureRing: () => ensureRing(s) });
  if (tab === "portal") return portalView({ $, esc, note, err, busyRun, ensureRing: () => ensureRing(s) });
  if (tab === "names") return namesView(s);
  if (tab === "messages") return messagesView(s);
  if (tab === "auctions") return auctionsView(s);
  if (tab === "settings") return settingsView(s);
  return walletView(s);
}

// ---- wallet: SOL balance on top, actions under it, then tokens / NFTs ----
let walletSub = "tokens";
// holdings dropdown: everything one balance holds (SOL first, then tokens by USD value), so many tokens never crowd the card
async function paintHoldings(id: string, sol: bigint, toks: R.Tok[]) {
  const el = document.getElementById(id) as HTMLSelectElement | null; if (!el) return;
  const px = await R.usdPrices(["SOL", ...toks.map(t => t.mint)]).catch(() => ({} as Record<string, number | null>));
  const rows = [{ m: "SOL", label: "SOL", txt: R.sol(sol), usd: R.usdOf(sol, 9, px.SOL) },
    ...toks.map(t => ({ m: t.mint, label: t.symbol || short(t.mint), txt: R.tokAmount(t.amount, t.decimals), usd: R.usdOf(t.amount, t.decimals, px[t.mint]) }))
      .sort((a, b) => (b.usd ?? -1) - (a.usd ?? -1))];
  const tot = rows.reduce((x, r) => x + (r.usd ?? 0), 0);
  el.innerHTML = `<option>${rows.length} holding${rows.length > 1 ? "s" : ""} · ${esc(R.fmtUsd(tot) || "$0.00")}</option>` +
    rows.map(r => `<option value="${esc(r.m)}">${esc(r.label)} · ${esc(r.txt)}${r.usd != null ? " · " + esc(R.fmtUsd(r.usd)) : ""}</option>`).join("");
  el.hidden = false;
}
async function walletView(s: any) {
  $("view").innerHTML = `<div class="card bal"><span class="k">SOL (public)</span><b id="sol" class="big">…</b><small id="solUsd" class="usd"></small><select id="holdPub" class="hsel" aria-label="public holdings" hidden></select><p class="tiny">${esc(curWallet(s).name)} · ${esc(acctName(curWallet(s), s.active.i))} · RPC ${esc(new URL(s.rpc).host)}</p>
      <p class="tiny ringline" id="walRing"></p>
      <div class="acts"><button id="aSend" class="chip">send SOL</button><button id="aRecv" class="chip">receive</button><button id="aPriv" class="chip">go private ◈</button></div><div id="actBox"></div></div>
    <nav class="seg"><button data-sub="tokens" class="${walletSub === "tokens" ? "on" : ""}">tokens</button><button data-sub="nfts" class="${walletSub === "nfts" ? "on" : ""}">NFTs</button></nav>
    <section id="sub"></section>`;
  document.querySelectorAll<HTMLButtonElement>("[data-sub]").forEach(b => (b.onclick = () => { walletSub = b.dataset.sub!; walletView(s) }));
  $("aPriv").onclick = () => { tab = "private"; home(s) };
  $("aRecv").onclick = () => { $("actBox").innerHTML = `<div class="sub-card"><p class="tiny">your public address (tap to copy):</p><p class="mono key" id="myAddr">${esc(s.address)}</p><div class="qrbox">${qrSvg(s.address)}</div></div>`; $("myAddr").onclick = () => navigator.clipboard.writeText(s.address).then(() => note("address copied", "ok")) };
  $("aSend").onclick = () => {
    $("actBox").innerHTML = `<div class="sub-card"><label>to (Solana address)<input id="pTo" spellcheck="false"></label><label>amount (SOL)<input id="pAmt" inputmode="decimal"></label>
      <button id="pGo" class="btn act">send</button><button id="pAll" class="btn ghost act">send all (empties this account)</button><p class="tiny">Public transfers are visible on chain. For a private send use "go private".</p></div>`;
    const go = (all: boolean) => busyRun(all ? "pAll" : "pGo", async () => {
      R.setOwner(s.address, signer);
      const to = ($("pTo") as HTMLInputElement).value.trim(), amt = all ? "all" as const : R.lamports(($("pAmt") as HTMLInputElement).value);
      note("sending…"); const sig = await R.sendPublic(s.rpc, to, amt); note(`sent ✓ ${sig.slice(0, 10)}…`, "ok"); walletView(s);
    });
    $("pGo").onclick = () => go(false); $("pAll").onclick = () => go(true);
  };
  cachedNames(s.address).then(n => { if (n.length || ringOpen) paintRingBadge(n); else { const w = document.getElementById("walRing"); if (w) w.innerHTML = `.ring names: <a href="#" id="loadNames">show</a> (opens your private wallet)`; const l = document.getElementById("loadNames"); if (l) l.onclick = e => { e.preventDefault(); ensureRing(s).catch(err) } } }).catch(() => {});
  if (walletSub === "nfts") nftsView(s, "sub"); else tokensView(s, "sub");
  try { const r = await rpcCall(s.rpc, "getBalance", [s.address, { commitment: "confirmed" }]); const el = document.getElementById("sol"); if (el) el.textContent = (r.value / 1e9).toLocaleString("en", { maximumFractionDigits: 6 }); R.publicTokens(s.rpc).then(t => paintHoldings("holdPub", BigInt(r.value), t)).catch(() => {}); R.usdPrices(["SOL"]).then(px => { const u = document.getElementById("solUsd"); if (u) u.textContent = px.SOL != null ? "≈ " + R.fmtUsd(R.usdOf(BigInt(r.value), 9, px.SOL)) : "" }) } catch (e) { const el = document.getElementById("sol"); if (el) { el.textContent = "—"; err(e) } }
}

// ---- settings: network, security, seed & keys, connected sites (each its own sub-menu) ----
let setSub = "";
async function settingsView(s: any) {
  const subs: [string, string, string][] = [["network", "network (RPC)", "custom Solana RPC for the public chain"], ["security", "security & auto-lock", "auto-lock time, lock now"], ["keys", "seed phrase & keys", `${curWallet(s).name}: show seed / private key, remove`], ["sites", "connected sites", "sites that can ask you to sign"]];
  if (!setSub) {
    $("view").innerHTML = `<div class="card">${subs.map(([k, l, d]) => `<button class="ditem srow" data-set="${k}"><b>${esc(l)}</b><small>${esc(d)}</small><span>›</span></button>`).join("")}</div>`;
    document.querySelectorAll<HTMLButtonElement>("[data-set]").forEach(b => (b.onclick = () => { setSub = b.dataset.set!; settingsView(s) }));
    return;
  }
  const back = `<button id="setBack" class="chip">‹ settings</button>`;
  if (setSub === "network") {
    $("view").innerHTML = `<div class="card">${back}<h3>network (RPC)</h3><label>Solana RPC (mainnet, https)<input id="rpc" value="${esc(s.rpc)}" spellcheck="false"></label>
      <button id="saveRpc" class="btn small">save RPC</button> <button id="resetRpc" class="btn ghost small">use seal.army (default)</button>
      <p class="tiny">Your RPC is used for the public chain only (balances, public sends, tokens, NFTs). Private features always go through seal.army. The RPC must be Solana mainnet (checked).</p></div>`;
    const save = async (url: string) => {
      try {
        if (url && !url.startsWith("https://seal.army/")) { const ok = await chrome.permissions.request({ origins: [new URL(url).origin + "/*"] }); if (!ok) throw new Error("permission to reach that RPC was refused") }
        if (url) { const gh = await rpcCall(url, "getGenesisHash", []); if (gh !== "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d") throw new Error("that RPC is not Solana mainnet") }
        await bg({ t: "setRpc", url }); note("RPC saved ✓", "ok"); s = await bg({ t: "state" }); settingsView(s);
      } catch (e) { err(e) }
    };
    $("saveRpc").onclick = () => save(($("rpc") as HTMLInputElement).value.trim());
    $("resetRpc").onclick = () => save("");
  } else if (setSub === "security") {
    $("view").innerHTML = `<div class="card">${back}<h3>security & auto-lock</h3><label>auto-lock after (minutes, 1–240)<input id="lockMin" type="number" min="1" max="240" value="${s.lockMin}"></label>
      <button id="saveLock" class="btn small">save</button><hr><button id="lockNow" class="btn ghost">lock now</button>
      <p class="tiny">Seal Wallet always needs your password to open, to add a wallet, and to show a seed phrase or private key.</p></div>`;
    $("saveLock").onclick = async () => { try { await bg({ t: "setLock", min: ($("lockMin") as HTMLInputElement).value }); note("auto-lock saved ✓", "ok"); s = await bg({ t: "state" }) } catch (e) { err(e) } };
    $("lockNow").onclick = async () => { await bg({ t: "lock" }); R.closeRing(); ringOpen = false; setSub = ""; render() };
  } else if (setSub === "keys") {
    $("view").innerHTML = `<div class="card">${back}<h3>${esc(curWallet(s).name)} ${impTag(curWallet(s))}</h3><p class="tiny">${curWallet(s).kind === "seed" ? "seed phrase wallet" : "imported private key"} · account: ${esc(acctName(curWallet(s), s.active.i))}</p>
      ${curWallet(s).kind === "seed" ? `<button id="reveal" class="btn ghost small">show seed phrase</button> ` : ""}<button id="revealKey" class="btn ghost small">show private key</button>${s.wallets.length > 1 ? ` <button id="rmWal" class="btn ghost small danger">remove this wallet</button>` : ""}<div id="seedBox"></div></div>`;
    const gate = (t: string, show: (r: any) => string) => () => {
      $("seedBox").innerHTML = `<label>password<input id="rpw" type="password"></label><button id="rgo" class="btn small">show</button>`;
      $("rgo").onclick = async () => { try { const r = await bg({ t, password: ($("rpw") as HTMLInputElement).value }); $("seedBox").innerHTML = show(r); setTimeout(() => { const b = document.getElementById("seedBox"); if (b) b.innerHTML = "" }, 60000) } catch (e) { err(e) } };
    };
    const rm = document.getElementById("rmWal"); if (rm) rm.onclick = () => {
      $("seedBox").innerHTML = `<p class="warn">Removes ${esc(curWallet(s).name)} from this app. Its funds stay on chain: you can import it again only with its ${curWallet(s).kind === "seed" ? "seed phrase" : "private key"}. Make sure you have it.</p><label>password<input id="rpw" type="password"></label><button id="rgo" class="btn small">remove</button>`;
      $("rgo").onclick = async () => { try { await bg({ t: "removeWallet", w: s.active.w, password: ($("rpw") as HTMLInputElement).value }); R.closeRing(); ringOpen = false; setSub = ""; render() } catch (e) { err(e) } };
    };
    const rv = document.getElementById("reveal"); if (rv) rv.onclick = gate("reveal", r => `<p class="warn">Never share these words.</p><ol class="words">${r.mnemonic.split(" ").map((w: string) => `<li>${esc(w)}</li>`).join("")}</ol>`);
    $("revealKey").onclick = gate("revealKey", r => `<p class="warn">Anyone with this key controls your wallet. Never share it.</p><p class="mono key">${esc(r.key)}</p>`);
  } else if (setSub === "sites") {
    $("view").innerHTML = `<div class="card">${back}<h3>connected sites</h3><ul id="sites" class="list"><li class="tiny">…</li></ul></div>`;
    const paintSites = async () => { const { sites } = await bg({ t: "sites" }); const o = Object.keys(sites || {}); $("sites").innerHTML = o.length ? o.map(x => `<li class="row"><b>${esc(x)}</b><button class="chip" data-forget="${esc(x)}">disconnect</button></li>`).join("") : `<li class="tiny">none yet. Open seal.army and pick "Seal Wallet" in its wallet list.</li>`; $("sites").querySelectorAll<HTMLButtonElement>("[data-forget]").forEach(b => (b.onclick = async () => { await bg({ t: "forget", origin: b.dataset.forget }); paintSites() })) };
    paintSites().catch(err);
  }
  const bb = document.getElementById("setBack"); if (bb) bb.onclick = () => { setSub = ""; settingsView(s) };
}

// private wallet mode per address (chrome.storage.local pmode): "seal" (default) or "solflare"
async function pmode(address: string): Promise<"seal" | "solflare"> { return ((await chrome.storage.local.get("pmode")).pmode || {})[address] === "solflare" ? "solflare" : "seal" }
async function setPmode(address: string, m: "seal" | "solflare") { const all = (await chrome.storage.local.get("pmode")).pmode || {}; if (m === "seal") delete all[address]; else all[address] = m; await chrome.storage.local.set({ pmode: all }) }
async function ensureRing(s: any) { if (!ringOpen) { note("opening your private wallet…"); const sf = (await pmode(s.address)) === "solflare" ? Uint8Array.from((await bg({ t: "solflareKey" })).hex.match(/../g).map((x: string) => parseInt(x, 16))) : undefined; await R.openRing(s.address, signer, sf); ringOpen = true; note(""); R.retryPendingBids().catch(() => {}); refreshRingNames(s.address).catch(() => {}) } }
// the .ring names that point to this account's private wallet, cached locally so they show without opening the ring again
async function cachedNames(address: string): Promise<string[]> { return ((await chrome.storage.local.get("ringNames")).ringNames || {})[address] || [] }
async function refreshRingNames(address: string) {
  const names = (await R.myNames()).filter(x => x.status === "active").map(x => x.name);
  const all = (await chrome.storage.local.get("ringNames")).ringNames || {}; all[address] = names; await chrome.storage.local.set({ ringNames: all });
  paintRingBadge(names);
}
function paintRingBadge(names: string[]) {
  const b = document.getElementById("ringBadge"); if (b) { b.textContent = names.length ? names.map(n => n + ".ring").join(" · ") : ""; b.hidden = !names.length }
  const w = document.getElementById("walRing"); if (w) w.innerHTML = names.length ? `@ ${names.map(n => `<b>${esc(n)}.ring</b>`).join(" · ")} <small>people can send to it privately</small>` : `no .ring name yet · <a href="#" id="getName">get one</a>`;
  const g = document.getElementById("getName"); if (g) g.onclick = e => { e.preventDefault(); tab = "names"; render() };
}

// Solflare card: seal.army mode = optional Solflare compatibility for the seal.army private wallet; Solflare mode = is this
// address registered with these keys (then Solflare and Seal Wallet show the same private balance)
async function paintSf(s: any) {
  const c = await R.solflareStatus(), el = document.getElementById("sfCard"); if (!el) return;
  const sh = (a: string) => `${esc(a.slice(0, 4))}…${esc(a.slice(-4))}`;
  const line = (on: boolean, what: string, a: string) => `<p class="tiny ${on ? "okc" : ""}">${on ? "✓" : "·"} ${what} <b>${sh(a)}</b>${on ? "" : " not registered yet"}</p>`;
  el.innerHTML = `<h3>Solflare</h3>${line(c.sealOn, "seal.army private wallet", c.sealAddr)}${line(c.sfOn, "Solflare-style wallet of this address", c.sfAddr)}`
    + (c.missing ? `<p class="tiny">register so Solflare users (Private Mode) can pay you privately. Both wallets are registered together.</p><button id="sfOn" class="btn act">register for Solflare</button>` : `<p class="tiny">Solflare users can pay both privately.</p>`);
  const other = R.otherCode(); if (other) el.innerHTML += `<p class="tiny">your seal.army private wallet: <a href="#" id="sfOther">send to it</a> (fills the send box)</p>`;
  const o = document.getElementById("sfOther"); if (o) o.onclick = e => { e.preventDefault(); ($("sTo") as HTMLInputElement).value = R.otherCode() || ""; ($("sAmt") as HTMLInputElement).focus() };
  const b = document.getElementById("sfOn"); if (b) b.onclick = () => busyRun("sfOn", async () => {
    const price = c.missing === 2 ? "0.0035" : "0.0022";
    if (!(await ask(`Register for Solflare: publishes ${c.missing === 2 ? "your 2 private wallet addresses" : "your private wallet address"} in the Helius registry so Solflare users (Private Mode) can pay you privately. Permanent: it can't be undone. Price: ${price} SOL from your private balance (seal.army pays the registration).`))) return;
    const sec = R.ringMode() === "seal" ? Uint8Array.from((await bg({ t: "solflareKey" })).hex.match(/../g).map((x: string) => parseInt(x, 16))) : undefined;
    const n = await R.registerForSolflare(t => note(t), sec); note(n ? "registered for Solflare ✓" : "already registered ✓", "ok"); await paintSf(s); paintRecv(s).catch(() => {});
  });
}
// the receive line: the ring: code (seal.army mode) or, in Solflare mode, the address itself (what Solflare and seal.army users pay)
async function paintRecv(s: any) {
  const lab = document.getElementById("recvLab"), el = document.getElementById("code"); if (!lab || !el) return;
  if (R.ringMode() === "solflare") {
    const st = await R.solflareStatus();
    lab.textContent = st.sfOn ? "Your address for private payments (Solflare and seal.army users pay it):" : "Your address for private payments (register for Solflare below first):";
    el.textContent = s.address; el.onclick = () => navigator.clipboard.writeText(s.address).then(() => note("address copied", "ok"));
  } else { const code = R.myCode(); lab.textContent = "Only you can see this. Your receive code (share it, or get a .ring name):"; el.textContent = code; el.onclick = () => navigator.clipboard.writeText(code).then(() => note("receive code copied", "ok")) }
}

async function privateView(s: any) {
  const pm = await pmode(s.address);
  $("view").innerHTML = `<div class="card"><span class="k">private wallet</span><div class="acts"><button class="chip${pm === "seal" ? " on" : ""}" id="pmSeal">seal.army</button><button class="chip${pm === "solflare" ? " on" : ""}" id="pmSf">Solflare</button></div>
      <p class="tiny">${pm === "seal" ? "your seal.army private wallet (same as on seal.army)." : "Solflare mode: the private wallet of this address itself, the same private balance Solflare Private Mode shows for it."}</p></div>
    <div class="card"><span class="k">private balance</span><b id="pbal" class="big">…</b><small id="pUsd" class="usd"></small><select id="holdPriv" class="hsel" aria-label="private holdings" hidden></select>
      <p class="tiny" id="recvLab">…</p><p id="code" class="mono key" title="copy">…</p></div>
    <div class="card" id="sfCard"><p class="tiny">Solflare: checking…</p></div>
    <div class="card"><h3>send privately</h3><label>to (name.ring, ring:… or Solflare address)<input id="sTo" spellcheck="false" placeholder="alice.ring"></label><label>amount (SOL, min 0.01)<input id="sAmt" inputmode="decimal"></label>
      <button id="sGo" class="btn act">send privately</button><p class="tiny">Fee 0.001 SOL. Nobody sees who, to whom or how much. Gas is free (paid by seal.army).</p></div>
    <div class="card"><h3>deposit into the ring</h3><label>amount (SOL, from your public balance)<input id="dAmt" inputmode="decimal"></label><button id="dGo" class="btn act">deposit</button>
      <p class="tiny">0.001 SOL fee. Deposits are public; what you do inside the ring is not.</p></div>
    <div class="card"><h3>withdraw</h3><label>to (public address, this wallet by default)<input id="wTo" autocomplete="off" spellcheck="false" value="${esc(s.address)}"></label><label>amount (SOL, empty = everything)<input id="wAmt" inputmode="decimal"></label><button id="wGo" class="btn act">withdraw</button>
      <p class="tiny">Free: seal.army pays the gas, also to a brand-new address with 0 SOL. Withdrawals are public. For more privacy: send privately to a second wallet first, then withdraw from that one.</p></div>`;
  const refresh = async () => {
    const v = await R.privateBalance(), el = document.getElementById("pbal"); if (el) el.textContent = R.sol(v) + " SOL";
    const px = await R.usdPrices(["SOL"]), u = document.getElementById("pUsd"); if (u) u.textContent = px.SOL != null ? "≈ " + R.fmtUsd(R.usdOf(v, 9, px.SOL)) : "";
    R.privateTokens().then(t => paintHoldings("holdPriv", v, t)).catch(() => {});
  };
  try {
    await ensureRing(s);
    await paintRecv(s);
    await refresh();
    paintSf(s).catch(() => {});
  } catch (e) { err(e) }
  const switchTo = (m: "seal" | "solflare") => async () => { if (m === pm) return; await setPmode(s.address, m); R.closeRing(); ringOpen = false; privateView(s) };
  $("pmSeal").onclick = switchTo("seal"); $("pmSf").onclick = switchTo("solflare");
  $("sGo").onclick = () => busyRun("sGo", async () => {
    const amt = R.lamports(($("sAmt") as HTMLInputElement).value), to = ($("sTo") as HTMLInputElement).value;
    const { label } = await R.resolveRecipient(to);
    const have = await R.privateBalance(); if (have < amt + R.SEND_FEE) throw new Error(`your private balance is ${R.sol(have)} SOL (send + 0.001 fee needs ${R.sol(amt + R.SEND_FEE)})`);
    const r = await R.sendPrivate(to, amt, t => note(t)); note(`sent privately to ${r.label} ✓`, "ok"); await refresh();
  });
  $("dGo").onclick = () => busyRun("dGo", async () => {
    const amt = R.lamports(($("dAmt") as HTMLInputElement).value);
    const got = await R.deposit(amt, t => note(t)); note(`credited ${R.sol(got)} SOL to your private balance ✓`, "ok"); await refresh();
  });
  $("wGo").onclick = () => busyRun("wGo", async () => {
    const v = ($("wAmt") as HTMLInputElement).value.trim(), amt = v ? R.lamports(v) : null;
    const to = ($("wTo") as HTMLInputElement).value.trim();
    await R.withdraw(amt, t => note(t), to); note(!to || to === s.address ? "withdrawn to your wallet ✓" : `withdrawn to ${to.slice(0, 4)}…${to.slice(-4)} ✓`, "ok"); await refresh();
  });
}

// history of the private wallet: rebuilt from the chain with this wallet's keys, newest first, 25 at a time
const H_LABEL: Record<string, string> = { deposit: "deposit", sent: "sent privately", received: "received privately", withdrawn: "withdrawn (public)" };
async function historyView(s: any) {
  $("view").innerHTML = `<div class="card"><h3>history</h3><p class="tiny">Only you can see this: it's read from the chain with your private keys, nothing is kept on seal.army. Who a send went to is remembered on this device only.</p>
      <label>token<select id="hTok"><option value="">all tokens</option></select></label>
      <ul id="hList" class="list hlist"><li class="tiny">…</li></ul><button id="hMore" class="btn ghost" hidden>show more</button></div>`;
  let rows: R.HistRow[] = [], shown = 0;
  const when = (t?: number) => t ? new Date(t * 1000).toISOString().slice(0, 16).replace("T", " ") + " UTC" : "…";
  const paint = async (more = false) => {
    const f = ($("hTok") as HTMLSelectElement).value, list = rows.filter(r => !f || r.mint === f);
    shown = more ? shown + 25 : 25;
    const page = list.slice(0, shown), times = await R.slotTimes(page.map(r => r.slot));
    $("hList").innerHTML = page.length ? page.map(r => `<li class="hrow"><span class="hk ${r.kind}">${esc(H_LABEL[r.kind])}</span><b>${r.kind === "sent" || r.kind === "withdrawn" ? "−" : "+"}${esc(R.tokAmount(r.amount, r.decimals))} ${esc(r.symbol)}</b>
        <small>${esc(when(times[String(r.slot)]))}${r.to ? ` · ${r.kind === "withdrawn" ? "to" : "to"} ${esc(r.to)}` : ""}${r.fee ? ` · fee ${esc(R.sol(r.fee))} SOL` : ""} · <a href="https://solscan.io/tx/${esc(r.sig)}" target="_blank" rel="noopener">tx ↗</a></small></li>`).join("") : `<li class="tiny">nothing yet.</li>`;
    ($("hMore") as HTMLElement).hidden = list.length <= shown;
  };
  try {
    await ensureRing(s); note("reading your history…");
    rows = await R.history(); note("");
    const toks = [...new Map(rows.map(r => [r.mint, r.symbol])).entries()];
    ($("hTok") as HTMLSelectElement).innerHTML = `<option value="">all tokens</option>` + toks.map(([m, sy]) => `<option value="${esc(m)}">${esc(sy)}</option>`).join("");
    ($("hTok") as HTMLSelectElement).onchange = () => paint().catch(err);
    $("hMore").onclick = () => paint(true).catch(err);
    await paint();
  } catch (e) { err(e) }
}

let timers: any[] = [];
function stopTimers() { timers.forEach(clearInterval); timers = [] }
const ago = (iso: string) => { const x = (Date.now() - Date.parse(iso)) / 1000; return x < 60 ? "now" : x < 3600 ? `${Math.floor(x / 60)}m` : x < 86400 ? `${Math.floor(x / 3600)}h` : `${Math.floor(x / 86400)}d` };
function qrSvg(text: string) { const q = qrcode(0, "M"); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }) }

// ---- .ring names: register (fee from the private balance), list, release, QR ----
async function namesView(s: any) {
  $("view").innerHTML = `<div class="card"><h3>your names</h3><ul id="mine" class="list"><li class="tiny">…</li></ul><div id="qr"></div></div>
    <div class="card"><h3>get a .ring name</h3><div class="rname"><input id="nName" maxlength="20" spellcheck="false" autocomplete="off" placeholder="yourname"><span>.ring</span></div>
      <p id="nAv" class="tiny">4–20 characters: a–z, 0–9 and - (not first or last)</p><button id="nGo" class="btn act">register</button>
      </div>`;
  try { await ensureRing(s) } catch (e) { return err(e) }
  const price = await R.namePrice();
  ($("nGo") as HTMLButtonElement).textContent = `register · ${R.sol(price.fee)} SOL`;
  if (price.closed) { ($("nGo") as HTMLButtonElement).disabled = true; ($("nGo") as HTMLButtonElement).textContent = "new names come through the ring call now" }
  const paintMine = async () => {
    const names = await R.myNames(), ST: Record<string, string> = { active: "✓ yours", pending: "confirming the fee…", held: "held, waiting for the fee", failed: "failed", transferring: "transferring…" };
    const many = names.filter(x => x.status === "active").length > 1;
    $("mine").innerHTML = names.length ? names.map(x => `<li class="row"><b>${esc(x.name)}.ring</b><small>${esc(ST[x.status] || x.status)}</small>${x.status === "active" ? `<button class="chip" data-qr="${esc(x.name)}">QR</button>${many ? (x.main ? `<button class="chip on" data-main="" title="shown to the people you message; click to show all your names again">main ✓</button>` : `<button class="chip" data-main="${esc(x.name)}" title="the one name people you message see">make main</button>`) : ""}<button class="chip" data-xfer="${esc(x.name)}">transfer</button>` : ""}${x.status === "active" || x.status === "held" ? `<button class="chip" data-rel="${esc(x.name)}">release</button>` : ""}</li>`).join("") : `<li class="tiny">no names yet: your receive code works too (private tab).</li>`;
    $("mine").querySelectorAll<HTMLButtonElement>("[data-qr]").forEach(b => (b.onclick = () => { const n = b.dataset.qr!; $("qr").innerHTML = `<div class="qrbox">${qrSvg(`https://seal.army/#/send?to=${n}.ring`)}<p class="tiny">scan to send privately to ${esc(n)}.ring</p></div>` }));
    $("mine").querySelectorAll<HTMLButtonElement>("[data-main]").forEach(b => (b.onclick = () => busyRun("", async () => { const n = b.dataset.main!; await R.setMainName(n); note(n ? `${n}.ring is your main name: the people you message see only this one` : "no main name: the people you message see all your names", "ok"); await paintMine() })));
    // transfer: to a ring: receive code only; the code is read back in full before anything is signed
    $("mine").querySelectorAll<HTMLButtonElement>("[data-xfer]").forEach(b => (b.onclick = () => {
      const n = b.dataset.xfer!;
      $("qr").innerHTML = `<div class="sub-card"><label>give ${esc(n)}.ring to (ring: receive code)<input id="xTo" spellcheck="false" autocomplete="off" placeholder="ring:…"></label><button id="xGo" class="btn act">transfer ${esc(n)}.ring</button><p class="tiny">Only a ring: private address. The new owner can use, transfer or release it; you can't take it back. Free.</p></div>`;
      $("xGo").onclick = () => busyRun("xGo", async () => {
        const t = R.transferTarget(($("xTo") as HTMLInputElement).value);
        if (!await ask(`Transfer ${n}.ring to this private address?\n\n${t.ring}\n\nCheck it character by character: payments to ${n}.ring will go there and you can't take the name back.`)) return;
        await R.transferName(n, t.code); note(`${n}.ring is being transferred: it moves within a minute`, "ok"); $("qr").innerHTML = ""; setTimeout(() => paintMine().catch(err), 1500);
      });
    }));
    $("mine").querySelectorAll<HTMLButtonElement>("[data-rel]").forEach(b => (b.onclick = () => busyRun("", async () => { const n = b.dataset.rel!; if (!await ask(`Release ${n}.ring? Anyone can register it after that (no refund).`)) return; await R.releaseName(n); note(`${n}.ring released`, "ok"); setTimeout(paintMine, 1500) })));
  };
  await paintMine().catch(err);
  const inp = $("nName") as HTMLInputElement, regBtn = $("nGo") as HTMLButtonElement; let tmr: any = 0, freeName = "";
  const label = regBtn.textContent || "register";
  const setFree = (n: string) => { freeName = n; regBtn.disabled = price.closed || !n; regBtn.textContent = n ? `register ${n}.ring · ${R.sol(price.fee)} SOL` : label };
  setFree("");
  inp.oninput = () => {
    inp.value = inp.value.toLowerCase().replace(/[^a-z0-9-]/g, ""); clearTimeout(tmr); setFree(""); const n = inp.value, av = $("nAv"); av.className = "tiny";
    if (!R.NAME_OK(n)) { av.textContent = "4–20 characters: a–z, 0–9 and - (not first or last)"; return }
    av.textContent = `checking ${n}.ring…`;
    tmr = setTimeout(async () => {
      const r = await R.nameStatus(n).catch(() => ({})); if (inp.value !== n) return;
      av.textContent = r.status === "free" ? `✓ ${n}.ring is free` : r.status === "active" ? `✗ ${n}.ring is taken` : r.status === "pending" ? `✗ ${n}.ring is being registered right now` : r.status === "reserved" ? `✗ ${n}.ring is reserved by seal.army` : r.status === "auction" ? `✗ ${n}.ring is up for auction` : "couldn't check: try again";
      av.className = "tiny " + (r.status === "free" ? "okc" : "bad");
      if (r.status === "free") setFree(n);
    }, 350);
  };
  $("nGo").onclick = () => busyRun("nGo", async () => { const n = inp.value.trim(); if (n !== freeName) throw new Error("check the name first: it must show ✓ free"); await R.registerName(n, t => note(t)); note(`${n}.ring is yours ✓ people can now send to it`, "ok"); inp.value = ""; await paintMine(); refreshRingNames(s.address).catch(() => {}) });
}

// ---- messenger: end-to-end encrypted, same as seal.army ----
let msgPeer: string | null = null;
async function messagesView(s: any) {
  $("view").innerHTML = `<div class="card"><div class="rname"><input id="mTo" spellcheck="false" autocomplete="off" placeholder="write to: alice.ring or ring:…"></div><button id="mOpen" class="btn small">write</button>
      <ul id="mList" class="list mlist"><li class="tiny">…</li></ul><p class="tiny"><a href="#" id="mDelAll">delete all my messages on seal.army</a></p></div>
    <div class="card" id="mThread" hidden><div class="mtop"><button id="mBack" class="chip">←</button><b id="mWho"></b><button id="mBlock" class="chip">block</button><button id="mDel" class="chip" title="delete everything you sent in this conversation">delete</button></div>
      <div id="mMsgs" class="mmsgs"></div><textarea id="mText" rows="2" maxlength="2000" placeholder="message… only they can read it"></textarea><button id="mSend" class="btn small">send</button>
      <p class="tiny">end-to-end encrypted: seal.army only stores ciphertext</p></div>`;
  try { await ensureRing(s) } catch (e) { return err(e) }
  const label = (peer: string, names: string[]) => names?.length ? `${names[0]}.ring` : `private wallet ${short(peer)}`;
  // the conversations list stays visible above an open chat: repainted by the chat poll too, so new conversations show up
  const paintList = async () => {
    const j = await R.inbox();
    $("mList").innerHTML = j.peers.length ? j.peers.map((x: any) => `<li class="row" data-peer="${esc(x.peer)}"><b>${esc(label(x.peer, x.names))}</b><small>${x.blocked ? "blocked" : x.unread ? `${x.unread} new` : x.mine ? "you wrote" : "they wrote"} · ${ago(x.last)}</small></li>`).join("") : `<li class="tiny">no conversations yet: write to a name.ring above.</li>`;
    $("mList").querySelectorAll<HTMLElement>("[data-peer]").forEach(li => (li.onclick = () => openThread(li.dataset.peer!).catch(err)));
  };
  const showInbox = async () => { msgPeer = null; ($("mThread") as HTMLElement).hidden = true; await paintList() };
  // a destructive button asks twice: the first click arms it for 4 s and says what a second click does
  const twice = (el: HTMLElement, armed: string, run: () => Promise<void>) => {
    const idle = el.textContent || "";
    el.onclick = async e => {
      e.preventDefault();
      if (el.dataset.arm !== "1") { el.dataset.arm = "1"; el.textContent = armed; setTimeout(() => { if (el.dataset.arm === "1") { el.dataset.arm = ""; el.textContent = idle } }, 4000); return }
      el.dataset.arm = ""; el.textContent = idle;
      try { await run() } catch (e) { err(e) }
    };
  };
  // delete my data: this wallet's inbox and every message it sent, on seal.army (the other side keeps what they wrote)
  twice($("mDelAll"), "click again: delete all my messages", async () => {
    const r = await R.deleteMyMessages();
    note(`deleted ${r.messages} message${r.messages === 1 ? "" : "s"} you sent and your inbox. the others keep only what they wrote.`, "ok");
    stopTimers(); await showInbox();
  });
  const openThread = async (peer: string) => {
    msgPeer = peer; ($("mThread") as HTMLElement).hidden = false;
    let shown = "";
    const paint = async () => {
      const j = await R.thread(peer); if (msgPeer !== peer) return;
      paintList().catch(() => {});
      $("mWho").textContent = label(peer, j.names); $("mBlock").textContent = j.blocked ? "unblock" : "block";
      $("mBlock").onclick = () => R.block(peer, !j.blocked).then(() => { note(j.blocked ? "unblocked" : "blocked: they can't write to you anymore", "ok"); paint() }).catch(err);
      const key = "k" + j.messages.map((m: any) => m.id).join(); if (key === shown) return; shown = key;
      const box = $("mMsgs");
      box.innerHTML = j.messages.length ? j.messages.map((m: any) => `<div class="mmsg${m.mine ? " mine" : ""}"><p>${m.text === null ? "<i>can't decrypt this message</i>" : esc(m.text)}</p><time>${new Date(m.at).toISOString().slice(5, 16).replace("T", " ")}</time></div>`).join("") : `<p class="tiny">no messages yet: only ${esc(label(peer, j.names))} can read what you write.</p>`;
      box.scrollTop = box.scrollHeight;
    };
    // handlers first: the thread is visible (and usable) while the first paint is still loading
    $("mSend").onclick = async () => { const ta = $("mText") as HTMLTextAreaElement, t = ta.value.trim(); if (!t) return; try { await R.sendMessage(peer, t); ta.value = ""; await paint() } catch (e) { err(e) } };
    ($("mText") as HTMLTextAreaElement).onkeydown = e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ($("mSend") as HTMLButtonElement).click() } };
    $("mMsgs").innerHTML = `<p class="tiny">…</p>`;
    // delete conversation: everything this wallet sent to the peer, and the conversation is cleared for it
    twice($("mDel"), "click again", async () => {
      await R.deleteMyMessages(peer);
      note("conversation deleted: everything you sent is gone and it's cleared for you. they keep only what they wrote.", "ok");
      shown = ""; await paint();
    });
    await paint(); stopTimers(); timers.push(setInterval(() => paint().catch(() => {}), 8000));
  };
  $("mBack").onclick = () => { stopTimers(); showInbox().catch(err) };
  $("mOpen").onclick = async () => { try { const r = await R.resolvePeer(($("mTo") as HTMLInputElement).value); ($("mTo") as HTMLInputElement).value = ""; await openThread(r.peer) } catch (e) { err(e) } };
  await showInbox().catch(err);
  timers.push(setInterval(() => { if (!msgPeer) showInbox().catch(() => {}) }, 20000));
}

// ---- sealed auctions: ongoing auctions, detail, sealed bid ----
const left = (iso: string) => { const x = (Date.parse(iso) - Date.now()) / 1000; if (x <= 0) return "closed"; const d = Math.floor(x / 86400), h = Math.floor(x % 86400 / 3600), m = Math.floor(x % 3600 / 60); return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m` };
async function auctionsView(s: any) {
  $("view").innerHTML = `<div class="card"><h3>live sealed auctions</h3><ul id="aList" class="list"><li class="tiny">…</li></ul>
    <p class="tiny">Sealed: nobody sees any bid amount, not even the seller, until the auction ends. <a id="aAll" href="#">all auctions on seal.army ↗</a></p></div><div id="aOne"></div>`;
  $("aAll").onclick = e => { e.preventDefault(); chrome.tabs.create({ url: "https://seal.army/#/auctions" }) };
  const all = await R.auctions().catch(e => { err(e); return [] as any[] });
  if (!document.getElementById("aList")) return;
  const live = all.filter(a => (a.status === "live" || a.status === "new") && Date.parse(a.closesAt) > Date.now());
  $("aList").innerHTML = live.length ? live.map(a => `<li class="row" data-auc="${esc(a.id)}">${R.img(a.image || a.items?.[0]?.image) ? `<img class="thumb" src="${esc(R.img(a.image || a.items?.[0]?.image))}" alt="">` : `<span class="thumb ph">${esc((a.title || "?").slice(0, 1))}</span>`}<b>${esc(a.title)}</b><small>${a.bids} bid${a.bids === 1 ? "" : "s"} · ${left(a.closesAt)}</small></li>`).join("") : `<li class="tiny">no live auctions right now.</li>`;
  $("aList").querySelectorAll<HTMLElement>("[data-auc]").forEach(li => (li.onclick = () => auctionDetail(s, li.dataset.auc!).catch(err)));
  if (s.address) R.setOwner(s.address, signer);
}
async function auctionDetail(s: any, id: string) {
  const a = await R.auction(id), im = R.img(a.image || a.items?.[0]?.image);
  $("aOne").innerHTML = `<div class="card">${im ? `<img class="hero-img" src="${esc(im)}" alt="">` : ""}<h2>${esc(a.title)}</h2>
    <p class="tiny">${a.bids} bid${a.bids === 1 ? "" : "s"} · closes in ${left(a.closesAt)} · ${a.hasMinimum ? "hidden minimum set" : "no minimum"} · rating ${esc(a.rating || "—")}</p>
    ${a.description ? `<p>${esc(a.description)}</p>` : ""}
    ${(a.items || []).map((it: any) => `<p class="tiny">• ${esc(it.name || it.symbol || it.mint)} ×${esc(String(it.amount))}${(it.checks || []).map((c: any) => `<br>&nbsp;&nbsp;${c.level === "ok" ? "✓" : c.level === "warn" ? "⚠" : "✗"} ${esc(c.text)}`).join("")}</p>`).join("")}
    <label>your sealed bid (SOL, min 0.01)<input id="bAmt" inputmode="decimal"></label><button id="bGo" class="btn act">place sealed bid</button>
    <p class="tiny">Paid from your private balance. Pay-your-bid: the highest bid wins and pays what it bid; every other bid is refunded privately when the auction ends.</p>
    <p class="tiny"><a id="bOpen" href="#">open on seal.army ↗</a></p></div>`;
  $("bOpen").onclick = e => { e.preventDefault(); chrome.tabs.create({ url: `https://seal.army/#/a/${a.id}` }) };
  $("bGo").onclick = () => busyRun("bGo", async () => { await ensureRing(s); const amt = R.lamports(($("bAmt") as HTMLInputElement).value); await R.bidAuction(a.id, amt, t => note(t)); note(`sealed bid placed: ${R.sol(amt)} SOL ✓`, "ok"); await auctionDetail(s, id) });
  $("aOne").scrollIntoView({ behavior: "smooth" });
}

// ---- tokens: public (send to any wallet, deposit into the ring) and private (send to name.ring / ring:, withdraw) ----
const tokUsd = (t: R.Tok, px: Record<string, number | null>) => R.usdOf(t.amount, t.decimals, px[t.mint]);
const sumUsd = (list: R.Tok[], px: Record<string, number | null>) => { const v = list.map(t => tokUsd(t, px)).filter((x): x is number => x != null); return v.length ? R.fmtUsd(v.reduce((a, b) => a + b, 0)) : "" };
const tokRow = (t: R.Tok, k: string, px: Record<string, number | null> = {}) => `<li class="row" data-tok="${k}">${t.image ? `<img class="thumb" src="${esc(t.image)}" alt="">` : `<span class="thumb ph">${esc((t.symbol || "?").slice(0, 1))}</span>`}<b>${esc(t.symbol || short(t.mint))}<small class="sub">${esc(t.name || short(t.mint))}</small></b><small>${esc(R.tokAmount(t.amount, t.decimals))}${px[t.mint] != null ? `<i class="usd">${esc(R.fmtUsd(tokUsd(t, px)))}</i>` : ""}</small></li>`;
async function tokensView(s: any, into = "view") {
  R.setOwner(s.address, signer);
  $(into).innerHTML = `<div class="card"><h3>public tokens <span id="pubUsd" class="usd"></span></h3><ul id="pubT" class="list"><li class="tiny">…</li></ul><div id="pubAct"></div></div>
    <div class="card"><h3>recover SOL</h3><p class="tiny">Every token account holds ~0.002 SOL of rent. Close the empty ones to get it back.</p><button id="recScan" class="btn small">find empty token accounts</button><div id="recBox"></div></div>
    <div class="card"><h3>private tokens (in the ring) <span id="privUsd" class="usd"></span></h3><ul id="privT" class="list"><li class="tiny">tap to load (opens your private wallet)</li></ul><div id="privAct"></div></div>`;
  $("recScan").onclick = () => busyRun("recScan", async () => {
    const list = await R.emptyTokenAccounts();
    if (!list.length) { $("recBox").innerHTML = `<p class="tiny">no empty token accounts: nothing to recover.</p>`; return }
    $("recBox").innerHTML = `<ul class="list">${list.map((a, i) => `<li class="row"><label class="chk"><input type="checkbox" data-rec="${i}" checked> <b>${esc(a.symbol || short(a.mint))}</b></label><small>${R.sol(a.lamports)} SOL</small></li>`).join("")}</ul>
      <button id="recGo" class="btn act">recover <span id="recSum"></span> SOL</button>`;
    const sum = () => { const v = list.filter((_, i) => ($("recBox").querySelector(`[data-rec="${i}"]`) as HTMLInputElement).checked).reduce((x, a) => x + a.lamports, 0); $("recSum").textContent = R.sol(v) };
    $("recBox").querySelectorAll("input[data-rec]").forEach(c => ((c as HTMLInputElement).onchange = sum)); sum();
    $("recGo").onclick = () => busyRun("recGo", async () => { const pick = list.filter((_, i) => ($("recBox").querySelector(`[data-rec="${i}"]`) as HTMLInputElement).checked); if (!pick.length) throw new Error("select at least one account"); const r = await R.closeAccounts(pick, t => note(t)); note(`recovered ${R.sol(r.got)} SOL from ${r.n} account(s) ✓`, "ok"); walletView(s) });
  });
  const pub = await R.publicTokens(s.rpc).catch(e => { err(e); return [] as R.Tok[] });
  if (!document.getElementById("pubT")) return;   // the user moved to another section meanwhile
  const pubPx = pub.length ? await R.usdPrices(pub.map(t => t.mint)) : {};
  if (!document.getElementById("pubT")) return;
  $("pubT").innerHTML = pub.length ? pub.map((t, i) => tokRow(t, "p" + i, pubPx)).join("") : `<li class="tiny">no tokens in this account.</li>`;
  $("pubUsd").textContent = sumUsd(pub, pubPx) ? "≈ " + sumUsd(pub, pubPx) : "";
  $("pubT").querySelectorAll<HTMLElement>("[data-tok]").forEach(li => (li.onclick = () => {
    const t = pub[Number(li.dataset.tok!.slice(1))];
    $("pubAct").innerHTML = `<div class="sub-card"><b>${esc(t.symbol || t.name || short(t.mint))}</b> <span class="mono">${esc(t.mint)}</span>
      <label>amount (you hold ${esc(R.tokAmount(t.amount, t.decimals))})<input id="tAmt" inputmode="decimal"></label>
      <label>send to (Solana address)<input id="tTo" spellcheck="false"></label><button id="tSend" class="btn act">send publicly</button>
      ${t.block ? `<p class="tiny bad">can't go into the ring: ${esc(t.block)}</p>` : `<button id="tDep" class="btn ghost act">deposit into the ring · 0.001 SOL</button>${t.warn ? `<p class="tiny warn">⚠ ${esc(t.warn)}</p>` : ""}`}</div>`;
    $("tSend").onclick = () => busyRun("tSend", async () => { const raw = R.tokRaw(($("tAmt") as HTMLInputElement).value, t.decimals); note("sending…"); const sig = await R.sendPublicToken(s.rpc, t, ($("tTo") as HTMLInputElement).value.trim(), raw); note(`sent ✓ ${sig.slice(0, 10)}…`, "ok"); walletView(s) });
    const dep = document.getElementById("tDep"); if (dep) dep.onclick = () => busyRun("tDep", async () => { await ensureRing(s); const raw = R.tokRaw(($("tAmt") as HTMLInputElement).value, t.decimals); const got = await R.depositToken(t, raw, x => note(x)); note(`credited ${R.tokAmount(got, t.decimals)} ${t.symbol} privately ✓`, "ok"); walletView(s) });
  }));
  const loadPriv = async () => {
    await ensureRing(s);
    const priv = await R.privateTokens();
    if (!document.getElementById("privT")) return;
    const privPx = priv.length ? await R.usdPrices(priv.map(t => t.mint)) : {};
    if (!document.getElementById("privT")) return;
    $("privT").innerHTML = priv.length ? priv.map((t, i) => tokRow(t, "v" + i, privPx)).join("") : `<li class="tiny">no private tokens yet: deposit one from your public tokens above.</li>`;
    $("privUsd").textContent = sumUsd(priv, privPx) ? "≈ " + sumUsd(priv, privPx) : "";
    $("privT").querySelectorAll<HTMLElement>("[data-tok]").forEach(li => (li.onclick = () => {
      const t = priv[Number(li.dataset.tok!.slice(1))];
      $("privAct").innerHTML = `<div class="sub-card"><b>${esc(t.symbol || t.name || short(t.mint))}</b> <span class="mono">${esc(t.mint)}</span>
        <label>amount (private balance ${esc(R.tokAmount(t.amount, t.decimals))})<input id="vAmt" inputmode="decimal"></label>
        <label>send privately to (name.ring or ring:…)<input id="vTo" spellcheck="false"></label><button id="vSend" class="btn act">send privately · 0.001 SOL fee</button>
        <button id="vWd" class="btn ghost act">withdraw to this wallet (empty amount = all)</button></div>`;
      $("vSend").onclick = () => busyRun("vSend", async () => { const raw = R.tokRaw(($("vAmt") as HTMLInputElement).value, t.decimals); const r = await R.sendPrivateToken(t, ($("vTo") as HTMLInputElement).value, raw, x => note(x)); note(`sent privately to ${r.label} ✓`, "ok"); loadPriv() });
      $("vWd").onclick = () => busyRun("vWd", async () => { const v = ($("vAmt") as HTMLInputElement).value.trim(); await R.withdrawToken(t, v ? R.tokRaw(v, t.decimals) : null, x => note(x)); note("withdrawn to your wallet ✓", "ok"); walletView(s) });
    }));
  };
  if (ringOpen) loadPriv().catch(err); else $("privT").onclick = () => { $("privT").onclick = null; $("privT").innerHTML = `<li class="tiny">…</li>`; loadPriv().catch(err) };
}

// ---- NFTs: public (transfer, burn with a safety step) and private (in the ring) ----
async function nftsView(s: any, into = "view") {
  R.setOwner(s.address, signer);
  $(into).innerHTML = `<div class="card"><h3>public NFTs</h3><div id="nGrid" class="ngrid"><p class="tiny">…</p></div><div id="nAct"></div></div>
    <div class="card"><h3>private NFTs (in the ring)</h3><p class="tiny">Private NFTs are not open yet: the ring's NFT support is being tested first. They will show here.</p></div>`;
  const list = await R.publicNfts().catch(e => { err(e); return [] as R.Nft[] });
  if (!document.getElementById("nGrid")) return;
  $("nGrid").innerHTML = list.length ? list.map((n, i) => `<button class="ncell" data-n="${i}">${n.image ? `<img src="${esc(n.image)}" alt="" loading="lazy">` : `<span class="ph">▣</span>`}<b>${esc(n.name)}</b><small>${esc(n.collection || n.kind)}</small></button>`).join("") : `<p class="tiny">no NFTs in this account.</p>`;
  $("nGrid").querySelectorAll<HTMLButtonElement>("[data-n]").forEach(b => (b.onclick = () => {
    const n = list[Number(b.dataset.n)];
    $("nAct").innerHTML = `<div class="sub-card">${n.image ? `<img class="hero-img" src="${esc(n.image)}" alt="">` : ""}<b>${esc(n.name)}</b><p class="tiny">${esc(n.kind)}${n.collection ? " · " + esc(n.collection) : ""}<br><span class="mono">${esc(n.id)}</span></p>
      ${n.supported ? `<label>transfer to (Solana address)<input id="nTo" spellcheck="false"></label><button id="nSend" class="btn act">transfer</button>
        <button id="nBurn" class="btn ghost act danger">burn…</button><div id="burnBox"></div>` : `<p class="tiny warn">${esc(n.why || "")}</p>`}</div>`;
    $("nAct").scrollIntoView({ behavior: "smooth" });
    if (!n.supported) return;
    $("nSend").onclick = () => busyRun("nSend", async () => { const sig = await R.transferNft(n, ($("nTo") as HTMLInputElement).value.trim()); note(`NFT sent ✓ ${sig.slice(0, 10)}…`, "ok"); walletView(s) });
    $("nBurn").onclick = () => {
      $("burnBox").innerHTML = `<p class="warn">⚠ Burning destroys "${esc(n.name)}" forever. Nobody can undo it, not even seal.army. You get back only ~0.002 SOL of rent.</p>
        <label>type BURN to confirm<input id="burnTxt" autocomplete="off"></label><button id="burnGo" class="btn act danger" disabled>burn forever</button>`;
      ($("burnTxt") as HTMLInputElement).oninput = () => { ($("burnGo") as HTMLButtonElement).disabled = ($("burnTxt") as HTMLInputElement).value.trim() !== "BURN" };
      $("burnGo").onclick = () => busyRun("burnGo", async () => { const sig = await R.burnNft(n); note(`burned ✓ ${sig.slice(0, 10)}…`, "ok"); walletView(s) });
    };
  }));
}

render().catch(err);
// auto-lock: go to the password screen the moment the key leaves the session; clicks and typing in the panel restart the timer
chrome.storage.session.onChanged.addListener(ch => { if (ch.address && !ch.address.newValue && !document.getElementById("pw")) { document.querySelectorAll(".modal").forEach(m => m.remove()); render().catch(err) } });
let touchedAt = 0;
const activity = () => { if (Date.now() - touchedAt < 30e3) return; touchedAt = Date.now(); bg({ t: "touch" }).catch(() => {}) };
document.addEventListener("click", activity, true); document.addEventListener("keydown", activity, true);
