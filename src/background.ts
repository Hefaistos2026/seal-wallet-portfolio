// Service worker: the only place that opens the vault and holds the unlocked key (chrome.storage.session = memory only,
// cleared when the browser closes; not readable by content scripts). Extension pages talk to it with chrome.runtime messages.
import { getTransactionDecoder, getTransactionEncoder, getBase64Decoder } from "@solana/kit";
import { accountSecret, b58, exportKey, isMnemonic, normalize, open, publicKeyOf, purposeNode, seal, sign, solanaSecret, type Vault } from "./keys";

const DEFAULT_RPC = "https://seal.army/rpc";
const LOCK_ALARM = "autolock";
const hex = (b: Uint8Array) => Array.from(b, x => x.toString(16).padStart(2, "0")).join("");
const unhex = (s: string) => Uint8Array.from(s.match(/../g)!.map(x => parseInt(x, 16)));

chrome.sidePanel?.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});

const local = async <T>(k: string): Promise<T | undefined> => (await chrome.storage.local.get(k))[k] as T | undefined;
async function settings() { return { rpc: (await local<string>("rpc")) || DEFAULT_RPC, lockMin: (await local<number>("lockMin")) || 15 } }
async function secret(): Promise<Uint8Array | null> { const s = (await chrome.storage.session.get("sk")).sk as string | undefined; return s ? unhex(s) : null }
async function touch() { const { lockMin } = await settings(); await chrome.alarms.create(LOCK_ALARM, { delayInMinutes: lockMin }) }

// ---- wallets: several seed phrases and single imported private keys in one app, one password for all ----
// local "wallets" = [{ id, name, kind: seed | key, imported, vault (the encrypted seed phrase or key), accounts: [addresses], names }]
// local "active" = { w, i }. Seed wallets derive accounts m/44'/501'/i'/0'. Session (memory only, while unlocked): each
// wallet's derivation node (seed) or key, plus the active account's key.
type W = { id: string; name: string; kind: "seed" | "key"; imported: boolean; vault: Vault; accounts: string[]; names: string[] };
const MAX_ACCOUNTS = 1000;
async function wallets(): Promise<W[]> {
  let ws = await local<W[]>("wallets");
  if (!ws) {   // one-time upgrade from the single-seed format (v0.1–0.8)
    const v = await local<Vault>("vault");
    ws = v ? [{ id: "w1", name: "Wallet 1", kind: "seed", imported: false, vault: v, accounts: (await local<string[]>("accounts")) || [], names: (await local<string[]>("names")) || [] }] : [];
    if (v) { await chrome.storage.local.set({ wallets: ws, active: { w: "w1", i: Number(await local<number>("active")) || 0 } }); await chrome.storage.local.remove(["vault", "accounts", "names"]) }
  }
  return ws;
}
const saveWallets = (ws: W[]) => chrome.storage.local.set({ wallets: ws });
async function active(): Promise<{ w: string; i: number }> { const a = await local<any>("active"); return a && typeof a === "object" ? a : { w: (await wallets())[0]?.id, i: 0 } }
function parseKey(raw: string): Uint8Array {
  const s = raw.trim(); let b: Uint8Array | null = null;
  try {
    if (s.startsWith("[")) b = Uint8Array.from(JSON.parse(s));
    else if (/^[0-9a-f]{64}([0-9a-f]{64})?$/i.test(s)) b = unhex(s.toLowerCase());
    else { const A = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"; let n = 0n; for (const c of s) { const k = A.indexOf(c); if (k < 0) throw 0; n = n * 58n + BigInt(k) } const out: number[] = []; while (n > 0n) { out.unshift(Number(n % 256n)); n /= 256n } for (const c of s) { if (c !== "1") break; out.unshift(0) } b = Uint8Array.from(out) }
  } catch { b = null }
  if (!b || (b.length !== 32 && b.length !== 64)) throw new Error("not a Solana private key (base58, a [64 numbers] array or hex)");
  const sk = b.slice(0, 32);
  if (b.length === 64 && b58(publicKeyOf(sk)) !== b58(b.slice(32))) throw new Error("that private key is damaged (its public half doesn't match)");
  return sk;
}
async function derive(id: string, i: number): Promise<Uint8Array> {
  const ws = await wallets(), w = ws.find(x => x.id === id); if (!w) throw new Error("no such wallet");
  const sec = ((await chrome.storage.session.get("secrets")).secrets || {})[id] as string | undefined; if (!sec) throw new Error("locked");
  const node = unhex(sec);
  try { return w.kind === "key" ? node.slice() : accountSecret(node, i) } finally { node.fill(0) }
}
async function setActive(id: string, i: number) {
  const ws = await wallets(), w = ws.find(x => x.id === id); if (!w) throw new Error("no such wallet");
  if (w.kind === "key") i = 0;
  const sk = await derive(id, i), address = b58(publicKeyOf(sk));
  await chrome.storage.session.set({ sk: hex(sk), address }); sk.fill(0);
  while (w.accounts.length <= i) w.accounts.push(""); w.accounts[i] = address;
  await saveWallets(ws); await chrome.storage.local.set({ active: { w: id, i }, address });
}
async function unlockAll(password: string) {
  const ws = await wallets(); if (!ws.length) throw new Error("no wallet yet");
  const secrets: Record<string, string> = {};
  for (const w of ws) {
    const plain = await open(w.vault, password);   // throws "wrong password"
    if (w.kind === "key") secrets[w.id] = plain; else { const node = purposeNode(plain); secrets[w.id] = hex(node); node.fill(0) }
  }
  await chrome.storage.session.set({ secrets });
  const a = await active(); await setActive(ws.find(x => x.id === a.w) ? a.w : ws[0].id, ws.find(x => x.id === a.w) ? a.i : 0);
  await touch();
}
// add a wallet (a seed phrase, new or imported, or one imported private key), encrypted with the same password
async function addWallet(m: any) {
  const ws = await wallets(), password = String(m.password || "");
  if (ws.length) await open(ws[0].vault, password); else if (password.length < 8) throw new Error("use a password of at least 8 characters");
  const id = "w" + Date.now().toString(36), name = String(m.name || "").trim().slice(0, 24) || `Wallet ${ws.length + 1}`;
  let w: W;
  if (m.kind === "key") {
    const sk = parseKey(String(m.key || "")), address = b58(publicKeyOf(sk));
    if (ws.some(x => x.accounts.includes(address))) { sk.fill(0); throw new Error("that address is already in Seal Wallet") }
    w = { id, name, kind: "key", imported: true, vault: await seal(hex(sk), password), accounts: [address], names: [] }; sk.fill(0);
  } else {
    const mnemonic = normalize(String(m.mnemonic || ""));
    if (!isMnemonic(mnemonic)) throw new Error("that is not a valid 12 or 24 word seed phrase");
    w = { id, name, kind: "seed", imported: !m.generated, vault: await seal(mnemonic, password), accounts: [], names: [] };
  }
  ws.push(w); await saveWallets(ws);
  await unlockAll(password); await setActive(id, 0); await touch();
  return { ok: true, id };
}
async function lock() { await chrome.storage.session.clear(); await chrome.alarms.clear(LOCK_ALARM) }
chrome.alarms.onAlarm.addListener(a => { if (a.name === LOCK_ALARM) lock() });

async function handle(m: any) {
  switch (m?.t) {
    case "state": {
      const ws = await wallets(), s = await chrome.storage.session.get("address");
      if (s.address) await touch();
      return { hasVault: ws.length > 0, unlocked: !!s.address, address: s.address || (await local<string>("address")) || null, active: await active(),
        wallets: ws.map(w => ({ id: w.id, name: w.name, kind: w.kind, imported: w.imported, accounts: w.accounts, names: w.names })), ...(await settings()) };
    }
    case "create": {   // the first wallet (a new or imported seed phrase, or a private key)
      if ((await wallets()).length && !m.replace) throw new Error("a wallet already exists on this browser");
      return addWallet(m);
    }
    case "addWallet": return addWallet(m);
    case "unlock": await unlockAll(String(m.password || "")); return { ok: true };
    case "lock": await lock(); return { ok: true };
    case "touch": { const s = await chrome.storage.session.get("address"); if (s.address) await touch(); return { unlocked: !!s.address } }   // panel activity keeps it unlocked
    case "reveal": {   // a wallet's seed phrase: password asked again every time
      const wid = m.w || (await active()).w, w = (await wallets()).find(x => x.id === wid); if (!w) throw new Error("no such wallet");
      if (w.kind !== "seed") throw new Error("this wallet is an imported private key: it has no seed phrase");
      return { mnemonic: await open(w.vault, String(m.password || "")) };
    }
    case "revealKey": {   // the active account's private key (Phantom import format): password asked again every time
      const a = await active(), w = (await wallets()).find(x => x.id === a.w); if (!w) throw new Error("no wallet");
      const plain = await open(w.vault, String(m.password || ""));
      const sk = w.kind === "key" ? unhex(plain) : solanaSecret(plain, a.i);
      try { return { key: exportKey(sk) } } finally { sk.fill(0) }
    }
    case "setRpc": {
      const url = String(m.url || "").trim();
      if (url && !/^https:\/\/[^\s/]+(\/\S*)?$/.test(url)) throw new Error("the RPC must be an https:// URL");
      await chrome.storage.local.set({ rpc: url || DEFAULT_RPC }); return { ok: true, rpc: url || DEFAULT_RPC };
    }
    case "setLock": { const n = Math.max(1, Math.min(240, Number(m.min) || 15)); await chrome.storage.local.set({ lockMin: n }); await touch(); return { ok: true } }
    case "solflareKey": {   // Solflare mode (opt-in): the private wallet IS the main key (Helius standard), so the side panel needs it while unlocked
      const sk = await secret(); if (!sk) throw new Error("locked");
      try { await touch(); return { hex: hex(sk) } } finally { sk.fill(0) }
    }
    case "signMessage": {   // raw ed25519 signature (seal.army private-wallet derivation, signed requests); extension pages only
      const sk = await secret(); if (!sk) throw new Error("locked");
      try { await touch(); return { signature: hex(sign(sk, unhex(String(m.hex || "")))) } } finally { sk.fill(0) }
    }
    case "pending": { const p = pendingReqs.get(m.id); if (!p) throw new Error("this request expired"); return { origin: p.origin, method: p.method, params: p.params, address: p.address, unlocked: !!(await chrome.storage.session.get("address")).address } }
    case "decide": return decide(m);
    case "sites": return { sites: await sites() };
    case "forget": { const all = await sites(); delete all[String(m.origin)]; await chrome.storage.local.set({ sites: all }); return { ok: true } }
    case "addAccount": {
      const wid = m.w || (await active()).w, ws = await wallets(), w = ws.find(x => x.id === wid); if (!w) throw new Error("no such wallet");
      if (w.kind === "key") throw new Error("an imported private key is a single address: add a seed wallet to derive more");
      if (w.accounts.length >= MAX_ACCOUNTS) throw new Error(`${MAX_ACCOUNTS} accounts per wallet at most: add another wallet`);
      await setActive(w.id, w.accounts.length); await touch(); return { ok: true };
    }
    case "switch": { const w = (await wallets()).find(x => x.id === m.w); const i = Number(m.i); if (!w || !Number.isInteger(i) || i < 0 || i >= Math.max(1, w.accounts.length)) throw new Error("no such account"); await setActive(w.id, i); await touch(); return { ok: true } }
    case "rename": { const ws = await wallets(), w = ws.find(x => x.id === m.w); if (!w) throw new Error("no such wallet"); w.names[Number(m.i)] = String(m.name || "").slice(0, 24); await saveWallets(ws); return { ok: true } }
    case "renameWallet": { const ws = await wallets(), w = ws.find(x => x.id === m.w); if (!w) throw new Error("no such wallet"); w.name = String(m.name || "").trim().slice(0, 24) || w.name; await saveWallets(ws); return { ok: true } }
    case "removeWallet": {   // password required; never the last wallet (use a fresh install for that)
      const ws = await wallets(), w = ws.find(x => x.id === m.w); if (!w) throw new Error("no such wallet");
      if (ws.length < 2) throw new Error("this is your only wallet");
      await open(w.vault, String(m.password || ""));
      const rest = ws.filter(x => x.id !== w.id); await saveWallets(rest);
      const sec = (await chrome.storage.session.get("secrets")).secrets || {}; delete sec[w.id]; await chrome.storage.session.set({ secrets: sec });
      if ((await active()).w === w.id) await setActive(rest[0].id, 0);
      return { ok: true };
    }
  }
  throw new Error("unknown request");
}

// ---- sites (Wallet Standard via content.ts): connect, sign message, sign / sign-and-send transaction ----
// The site's origin comes from Chrome (sender.origin). Every request opens an approval window; nothing is signed without it.
type Pending = { origin: string; method: string; params: any; address: string | null; ok: (v: any) => void; bad: (e: Error) => void; win?: number };
const pendingReqs = new Map<string, Pending>();
const sites = async () => (await local<Record<string, number>>("sites")) || {};
async function dapp(m: any, origin: string) {
  const s = await chrome.storage.session.get("address"), address = (s.address as string) || (await local<string>("address")) || null;
  if (!(await wallets()).length) throw new Error("set up Seal Wallet first (click its icon)");
  const connected = !!(await sites())[origin];
  if (m.method === "disconnect") { const all = await sites(); delete all[origin]; await chrome.storage.local.set({ sites: all }); return {} }
  if (m.method === "connect") {
    if (connected && s.address) return { address };
    if (m.params?.silent) return {};
  } else {
    if (!connected) throw new Error("connect first");
    if (m.params?.address !== address) throw new Error("unknown account");
    if (m.method !== "signMessage" && m.params?.chain && m.params.chain !== "solana:mainnet") throw new Error("Seal Wallet only supports Solana mainnet");
  }
  const id = crypto.randomUUID();
  return new Promise((ok, bad) => {
    pendingReqs.set(id, { origin, method: m.method, params: m.params || {}, address, ok, bad });
    chrome.windows.create({ url: `approve.html?id=${id}`, type: "popup", width: 400, height: 640 }).then(w => { const p = pendingReqs.get(id); if (p) p.win = w.id });
  });
}
chrome.windows.onRemoved.addListener(win => { for (const [id, p] of pendingReqs) if (p.win === win) { pendingReqs.delete(id); p.bad(new Error("rejected")) } });
const hexd = (h: string) => Uint8Array.from((h.match(/../g) || []).map(x => parseInt(x, 16)));
async function decide(m: any) {
  const p = pendingReqs.get(m.id); if (!p) throw new Error("this request expired");
  if (!m.ok) { pendingReqs.delete(m.id); p.bad(new Error("rejected by the user")); return { ok: true } }
  if (!(await chrome.storage.session.get("address")).address) {   // locked: the approval window asked for the password
    await unlockAll(String(m.password || ""));
  }
  const sk = await secret(); if (!sk) throw new Error("locked");
  const address = (await chrome.storage.session.get("address")).address as string;
  try {
    let result: any;
    if (p.method === "connect") { const all = await sites(); all[p.origin] = Date.now(); await chrome.storage.local.set({ sites: all }); result = { address } }
    else if (p.method === "signMessage") result = { signature: hex(sign(sk, hexd(p.params.message))) };
    else {
      const tx: any = getTransactionDecoder().decode(hexd(p.params.tx));
      if (!(address in tx.signatures)) throw new Error("this transaction does not need your signature");
      const signed = { ...tx, signatures: { ...tx.signatures, [address]: sign(sk, new Uint8Array(tx.messageBytes)) } };
      const bytes = new Uint8Array(getTransactionEncoder().encode(signed));
      if (p.method === "signTransaction") result = { tx: hex(bytes) };
      else {
        const { rpc } = await settings();
        const r = await (await fetch(rpc, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "sendTransaction", params: [getBase64Decoder().decode(bytes), { encoding: "base64" }] }) })).json();
        if (r.error) throw new Error(r.error.message || "send failed");
        result = { signature: r.result };
      }
    }
    pendingReqs.delete(m.id); await touch(); p.ok(result); return { ok: true };
  } finally { sk.fill(0) }
}

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  // a site, through our content script (top frame only): its origin comes from Chrome
  if (m?.t === "dapp" && sender.id === chrome.runtime.id && sender.tab && sender.frameId === 0 && sender.origin && /^https:\/\//.test(sender.origin)) {
    dapp(m, sender.origin).then(r => reply({ result: r }), e => reply({ error: String(e?.message || e) }));
    return true;
  }
  // everything else: only our own extension pages (side panel, approval window), never content scripts or web pages
  if (sender.id !== chrome.runtime.id || !sender.url?.startsWith(`chrome-extension://${chrome.runtime.id}/`)) { reply({ error: "not allowed" }); return false }
  handle(m).then(r => reply(r), e => reply({ error: String(e?.message || e) }));
  return true;
});
