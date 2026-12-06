// The ring (Helius Privacy Rings through seal.army): private balance, deposit, private send, withdraw.
// Same protocol and messages as the seal.army website, so the private wallet is the same one the site shows for this key.
// Every ring call goes to seal.army (the Helius key stays on our server). The relayer pays the gas when it is up.
import "./shim";
import { SOL_MINT, ShieldedAddress, ShieldedKeypair, SigningKey, Wallet, buildRegistrationTransaction, buildWithdrawalTransaction, createSprClient, initializePoseidon, syncWallet, type Bytes32 } from "@heliuslabs/spr";
import { isWalletRegistered, resolveRegisteredAddress, validateRegisteredKeypair } from "@heliuslabs/spr/internal";
import { LocalKeys, SignedTeePolicy } from "@heliuslabs/spr/client";
import { TransactWithdrawal, transactInstruction } from "@heliuslabs/spr/interface";
import { AssetRegistry, ConfidentialTransfer, LocalShieldedKeys, ProofInputUtxo, WithdrawalTarget } from "@heliuslabs/spr/transaction";
import {
  address, appendTransactionMessageInstructions, createNoopSigner, createTransactionMessage, getBase58Decoder, getBase58Encoder,
  getBase64EncodedWireTransaction, partiallySignTransactionMessageWithSigners, pipe, setTransactionMessageConfig,
  setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash, type Address, type Instruction, type TransactionSigner,
  getCompiledTransactionMessageDecoder, getBase64Decoder, signTransactionWithSigners, getTransactionEncoder,
} from "@solana/kit";
import { Connection, PublicKey, SystemProgram, Transaction } from "@solana/web3.js";
import { ed25519, x25519 } from "@noble/curves/ed25519.js";

export const ORIGIN = "https://seal.army";
const KEY_MESSAGE = "seal.army: sign to unlock your private wallet.\n\nThis does not move any funds and costs nothing.";   // never change: same private wallet as the website
const MEMO = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";
export const SEND_FEE = 1_000_000n, MIN_SEND = 10_000_000n;
const NAME_RE = /^[a-z0-9](?:[a-z0-9-]{0,18}[a-z0-9])?$/;
const hex = (b: Uint8Array) => [...b].map(x => x.toString(16).padStart(2, "0")).join("");
const unhex = (h: string) => Uint8Array.from(h.match(/../g)!.map(x => parseInt(x, 16)));
export const b58 = { enc: (b: Uint8Array) => getBase58Decoder().decode(b), dec: (s: string) => new Uint8Array(getBase58Encoder().encode(s)) };
export const sol = (l: bigint | number) => (Number(l) / 1e9).toLocaleString("en", { maximumFractionDigits: 6 });
export const lamports = (s: string) => { const v = String(s).trim(); if (!/^\d+(\.\d{1,9})?$/.test(v)) throw new Error("enter an amount like 0.25"); const [a, b = ""] = v.split("."); return BigInt(a) * 1_000_000_000n + BigInt((b + "000000000").slice(0, 9)) };

type Signer = (msg: Uint8Array) => Promise<Uint8Array>;   // the background's ed25519 signature with the public wallet key

// Audit before sending: every signature and every transaction is shown to the user first, with the exact
// message / transaction bytes (base64, copyable) and a link to open it in the Solana Explorer inspector.
export type Review = { title: string; lines: [string, string][]; programs?: string[]; accounts?: string[]; text?: string; messageB64?: string; txB64?: string };
let reviewHook: (r: Review) => Promise<boolean> = async () => true;
export const setReview = (f: (r: Review) => Promise<boolean>) => { reviewHook = f };
async function review(r: Review) { if (!(await reviewHook(r))) throw new Error("cancelled") }
const b64 = (b: Uint8Array) => getBase64Decoder().decode(b);
function legacyParts(tx: Transaction) {
  const m = tx.compileMessage();
  return { programs: [...new Set(tx.instructions.map(i => i.programId.toBase58()))], accounts: m.accountKeys.map(k => k.toBase58()), messageB64: b64(tx.serializeMessage()) };
}
let client: Awaited<ReturnType<typeof createSprClient>> | null = null;
// a fresh client = a fresh Helius prover session (signed TEE policy downloaded again, enclave attested again)
const newClient = () => createSprClient({ solanaRpcUrl: `${ORIGIN}/rpc`, indexerUrl: `${ORIGIN}/spr`, proverUrl: `${ORIGIN}/spr`, proofDataSource: "prover", proverTee: SignedTeePolicy.forNetwork("mainnet") } as any);
const assets = new AssetRegistry();
export const conn = new Connection(`${ORIGIN}/rpc`, "confirmed");
let kp: ShieldedKeypair | null = null, sk: SigningKey | null = null, msgX: Uint8Array | null = null, owner = "", signOwner: Signer | null = null;
// private wallet mode: "seal" (default) = the seal.army private wallet (derived from the KEY_MESSAGE signature, same as the website);
// "solflare" = the Helius standard wallet of the main key itself (same private balance Solflare Private Mode shows for this address)
let mode: "seal" | "solflare" = "seal", altKp: ShieldedKeypair | null = null, altSk: SigningKey | null = null;
export const ringMode = () => mode;

// the public wallet (address + background signer): enough for public sends, no private wallet needed
export const setOwner = (ownerAddress: string, signer: Signer) => { owner = ownerAddress; signOwner = signer };
export async function openRing(ownerAddress: string, signer: Signer, solflareSecret?: Uint8Array) {
  await review({ title: "sign a message (free, moves no funds)", lines: [["why", "unlocks your private wallet (same one seal.army shows for this key)"]], text: KEY_MESSAGE, messageB64: b64(new TextEncoder().encode(KEY_MESSAGE)) });
  if (!client) { await initializePoseidon(); client = await newClient() }
  owner = ownerAddress; signOwner = signer;
  const sig = await signer(new TextEncoder().encode(KEY_MESSAGE));
  const seed = new Uint8Array(await crypto.subtle.digest("SHA-256", sig)) as Bytes32;
  try { sk = SigningKey.fromEd25519Bytes(seed.slice() as Bytes32); kp = ShieldedKeypair.fromKeypair(sk); msgX = ed25519.utils.toMontgomerySecret(seed); msgKeys.clear(); for (const f of seedHooks) f(seed.slice(), ownerAddress) } finally { seed.fill(0) }
  mode = "seal"; altKp = null;
  if (solflareSecret) {   // Solflare mode: the main key is the private signing key (Helius standard derivation, "TSPP/derive/v1")
    try {
      const k2 = SigningKey.fromEd25519Bytes(solflareSecret.slice() as Bytes32);
      if (b58.enc(ed25519.getPublicKey(solflareSecret)) !== ownerAddress) throw new Error("key mismatch");
      altKp = kp; altSk = sk; kp = ShieldedKeypair.fromKeypair(k2); sk = k2; msgX?.fill(0); msgX = ed25519.utils.toMontgomerySecret(solflareSecret); msgKeys.clear(); mode = "solflare";
    } finally { solflareSecret.fill(0) }
  }
}
// Ops (private test build) derives its own keys from the same seed: it gets a copy when the private wallet opens
const seedHooks: ((seed: Uint8Array, owner: string) => void)[] = [];
export const onRingSeed = (f: (seed: Uint8Array, owner: string) => void) => { seedHooks.push(f) };
export const closeRing = () => { kp = null; altKp = null; altSk = null; mode = "seal"; sk = null; msgX?.fill(0); msgX = null; msgKeys.clear(); owner = ""; signOwner = null };
export const myCode = () => "ring:" + b58.enc(kp!.shieldedAddress().toBytes());
export const gasAddress = () => kp!.toSolanaSigner().address;

async function privateWallet(k: ShieldedKeypair = kp!) {
  const w = new Wallet({ identity: k.shieldedAddress(), registry: assets });
  await syncWallet({ wallet: w, keys: LocalShieldedKeys.fromKeypair(k), client: client!, config: { pageLimit: 50 } });
  return w;
}
// Solflare mode: top up this wallet's private SOL from the seal.army private wallet (a direct private transfer between your own
// two private wallets: no seal.army fee, gas by the relayer) when it has less than `need`
async function fundFromSeal(need: bigint, note: (s: string) => void) {
  if (mode !== "solflare" || !altKp) return;
  const have = BigInt((await privateWallet()).balance(SOL_MINT).amount); if (have >= need) return;
  const from = altKp, w = await privateWallet(from), alt = BigInt(w.balance(SOL_MINT).amount), amt = need - have;
  if (alt < amt) return;
  const picked = await pick(w, amt), fromSigner = from.toSolanaSigner();
  note(`moving ${sol(amt)} SOL from your seal.army private wallet…`);
  await privateTx(async fp => {
    const t = new ConfidentialTransfer(from.shieldedAddress(), picked.map(u => ProofInputUtxo.fromKeypair(u, from)), fp);
    t.send(kp!.shieldedAddress(), SOL_MINT, amt);
    const data = await client!.proveTransact(t.sign(from, assets), LocalKeys.fromKeypair(from, client!.proofService));
    return [await transactInstruction({ payer: payerSigner(fp), ownerSigners: [fromSigner], inputTree: client!.tree, outputTree: client!.tree, data })];
  }, note, { title: "move between your private wallets", lines: [["from", "your seal.army private wallet"], ["to", "your Solflare-mode private wallet (" + kp!.toSolanaSigner().address + ")"], ["amount", `${sol(amt)} SOL`], ["seal.army fee", "none"]] });
  for (let i = 0; i < 15; i++) { if (BigInt((await privateWallet()).balance(SOL_MINT).amount) >= need) return; await new Promise(r => setTimeout(r, 2000)) }
}
export async function privateBalance() { return BigInt((await privateWallet()).balance(SOL_MINT).amount) }

// a public SOL payment from the wallet (optionally with a memo), signed by the background, sent through seal.army
async function publicPay(to: string, amount: bigint, memo?: string, what = "public SOL transfer") {
  const tx = new Transaction();
  tx.add(SystemProgram.transfer({ fromPubkey: new PublicKey(owner), toPubkey: new PublicKey(to), lamports: Number(amount) }));
  if (memo) tx.add({ programId: new PublicKey(MEMO), keys: [], data: (globalThis as any).Buffer.from(memo, "utf8") } as any);
  tx.feePayer = new PublicKey(owner); tx.recentBlockhash = (await conn.getLatestBlockhash()).blockhash;
  await review({ title: what, lines: [["from", owner], ["to", to], ["amount", `${sol(amount)} SOL`], ...(memo ? [["memo", memo] as [string, string]] : []), ["network fee", "~0.000005 SOL, paid by you"]], ...legacyParts(tx) });
  tx.addSignature(new PublicKey(owner), (globalThis as any).Buffer.from(await signOwner!(tx.serializeMessage())));
  const sig = await conn.sendRawTransaction(tx.serialize());
  for (let i = 0; i < 60; i++) { const st = (await conn.getSignatureStatuses([sig])).value[0]; if (st?.err) throw new Error("transaction failed"); if (st?.confirmationStatus === "confirmed" || st?.confirmationStatus === "finalized") return sig; await new Promise(r => setTimeout(r, 1000)) }
  throw new Error("not confirmed after 60 s: " + sig);
}

// deposit through the seal.army platform (0.001 SOL fee): public tx with the private address in a memo, then wait for the credit
export async function deposit(amount: bigint, progress: (s: string) => void) {
  const p = (await (await fetch(`${ORIGIN}/api/sales`)).json()).platform;
  if (!p?.platform) throw new Error("deposits are not available right now");
  if (amount < BigInt(p.minDeposit)) throw new Error(`minimum deposit is ${sol(BigInt(p.minDeposit))} SOL`);
  const before = await privateBalance();
  const s = await publicPay(p.platform, amount, "sealed:" + hex(kp!.shieldedAddress().toBytes()), "deposit into the ring (public transfer to the seal.army platform)");
  progress(`sent (${s.slice(0, 8)}…), waiting for the credit…`);
  for (let i = 0; i < 24; i++) { await new Promise(r => setTimeout(r, 5000)); const now = await privateBalance(); if (now > before) return now - before }
  throw new Error("not credited yet after 2 min: it will show up shortly");
}

// ---- private transactions: relayed (seal.army pays the gas) or paid from the private wallet's own gas account ----
let relayAt = 0, relayAddr: string | null = null;
async function relayer() {
  if (Date.now() - relayAt > 60e3) { relayAt = Date.now(); try { const r = await fetch(`${ORIGIN}/api/ring/relay`); const j = r.ok ? await r.json() : null; relayAddr = j?.open ? j.relayer : null } catch { relayAddr = null } }
  return relayAddr;
}
const payerSigner = (fp: Address): TransactionSigner => fp === kp!.toSolanaSigner().address ? kp!.toSolanaSigner() : createNoopSigner(fp);
async function sendTx(feePayer: TransactionSigner, ixs: readonly Instruction[], relay: boolean, what: Review) {
  const { value: life } = await client!.solanaRpc.getLatestBlockhash().send();
  const tx = await partiallySignTransactionMessageWithSigners(pipe(createTransactionMessage({ version: 1 }),
    m => setTransactionMessageFeePayerSigner(feePayer, m), m => setTransactionMessageLifetimeUsingBlockhash(life, m),
    m => setTransactionMessageConfig({ computeUnitLimit: 450_000, loadedAccountsDataSizeLimit: 64 * 1024 * 1024 }, m),
    m => appendTransactionMessageInstructions(ixs, m)));
  const wire = getBase64EncodedWireTransaction(tx);
  const cm: any = getCompiledTransactionMessageDecoder().decode(tx.messageBytes), accts: string[] = cm.staticAccounts || [];
  const progs = cm.instructionHeaders ? cm.instructionHeaders.map((h: any) => accts[h.programAccountIndex]) : (cm.instructions || []).map((i: any) => accts[i.programAddressIndex]);
  await review({ ...what, lines: [...what.lines, ["network fee", relay ? "paid by seal.army (relayer " + accts[0] + ")" : "paid from your private wallet's gas (" + accts[0] + ")"]], programs: [...new Set(progs as string[])], accounts: accts, messageB64: b64(new Uint8Array(tx.messageBytes)), txB64: wire });
  let signature: string;
  if (relay) {
    const r = await fetch(`${ORIGIN}/api/ring/relay`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tx: wire }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.signature) throw Object.assign(new Error(j.error || "free gas unavailable"), { relay: true });
    signature = j.signature;
  } else signature = await client!.solanaRpc.sendTransaction(wire, { encoding: "base64" }).send();
  await client!.confirmTransaction(signature as any);
  return signature;
}
// The prover check can fail on a session that has been open a long time (stale policy or enclave key): start a fresh
// session and try once more. Nothing was signed or sent yet when it fails, so the retry is safe.
async function privateTx(build: (fp: Address) => Promise<Instruction[]>, note: (s: string) => void, what: Review) {
  try { return await privateTxOnce(build, note, what) }
  catch (e: any) {
    if (!String(e?.code || "").startsWith("CLIENT_PROVER_TEE")) throw e;
    note(`the Helius prover check failed (${teeCheck(e)}): starting a fresh session and trying again…`);
    client = await newClient();
    try { return await privateTxOnce(build, note, what) }
    catch (e2: any) { if (String(e2?.code || "").startsWith("CLIENT_PROVER_TEE")) throw new Error(`the Helius prover check failed twice (${teeCheck(e2)}): nothing was sent. Try again in a minute`); throw e2 }
  }
}
const teeCheck = (e: any) => [e?.code, e?.details?.check].filter(Boolean).join(": ");
async function privateTxOnce(build: (fp: Address) => Promise<Instruction[]>, note: (s: string) => void, what: Review) {
  const me = kp!.toSolanaSigner(), rel = await relayer();
  if (rel) {
    try { return await sendTx(createNoopSigner(address(rel)), await build(address(rel)), true, what) }
    catch (e: any) { if (!e?.relay) throw e; relayAt = 0; note(`free gas unavailable (${e.message}): paying the network fee yourself`) }
  }
  const gas = BigInt(await conn.getBalance(new PublicKey(me.address)));
  if (gas < 20_000n) { note("topping up gas for the network fee (0.003 SOL, stays yours)"); await publicPay(me.address, 3_000_000n - gas, undefined, "gas top-up for your private wallet (stays yours)") }
  return sendTx(me, await build(me.address), false, what);
}
async function pick(w: Wallet, total: bigint) {
  const utxos = [...w.balance(SOL_MINT).utxos].sort((a: any, b: any) => (b.amount > a.amount ? 1 : -1));
  const picked: any[] = []; let sum = 0n; for (const u of utxos as any[]) { if (sum >= total) break; picked.push(u); sum += BigInt(u.amount) }
  if (sum < total) throw new Error(`your private balance is ${sol(sum)} SOL`);
  return picked;
}

// a receive code (ring:…), a hex private address or a .ring name -> the recipient's private address
export async function resolveRecipient(raw: string): Promise<{ to: ShieldedAddress; label: string }> {
  const s = raw.trim();
  if (!s) throw new Error("enter a receive code (ring:…) or a .ring name");
  if (/^ring:/i.test(s)) { try { return { to: ShieldedAddress.fromBytes(b58.dec(s.slice(5).trim())), label: s.slice(0, 11) + "…" } } catch { throw new Error("that receive code is not valid") } }
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s)) {   // a normal address in the Helius registry (Solflare Private Mode / Solflare compatibility)
    const r = await resolveRegisteredAddress({ rpc: client!, owner: address(s) } as any).catch(() => undefined);
    if (r) return { to: r.address, label: `${s.slice(0, 4)}…${s.slice(-4)} (Private Mode)` };
    throw new Error("that normal Solana address can't receive privately: ask for their ring: code or .ring name, or to turn on Solflare Private Mode");
  }
  const n = s.toLowerCase().replace(/\.ring$/, "");
  if (!NAME_RE.test(n)) throw new Error("not a receive code or a .ring name");
  const r = await (await fetch(`${ORIGIN}/api/ring/name?n=${encodeURIComponent(n)}`)).json();
  if (r.status !== "active") throw new Error(`${n}.ring ${r.status === "reserved" || r.status === "auction" ? "is reserved: nobody owns it yet" : "is not registered"}`);
  return { to: ShieldedAddress.fromBytes(unhex(r.code)), label: `${n}.ring` };
}

// private send: amount to the recipient + the 0.001 SOL send fee to seal.army, one proof, one transaction
export async function sendPrivate(toRaw: string, amount: bigint, note: (s: string) => void) {
  if (amount < MIN_SEND) throw new Error(`minimum private send is ${sol(MIN_SEND)} SOL`);
  const { to, label } = await resolveRecipient(toRaw);
  const info = await (await fetch(`${ORIGIN}/api/ring/info`)).json(); if (!info?.feeShielded) throw new Error("private sends are not available right now");
  const fee = ShieldedAddress.fromBytes(unhex(info.feeShielded));
  const w = await privateWallet(), picked = await pick(w, amount + SEND_FEE), me = kp!.toSolanaSigner();
  note(`proving the private transfer to ${label}…`);
  const sig = await privateTx(async fp => {
    const t = new ConfidentialTransfer(kp!.shieldedAddress(), picked.map(u => ProofInputUtxo.fromKeypair(u, kp!)), fp);
    t.send(to, SOL_MINT, amount); t.send(fee, SOL_MINT, SEND_FEE);
    const data = await client!.proveTransact(t.sign(kp!, assets), LocalKeys.fromKeypair(kp!, client!.proofService));
    return [await transactInstruction({ payer: payerSigner(fp), ownerSigners: [me], inputTree: client!.tree, outputTree: client!.tree, data })];
  }, note, { title: "private send", lines: [["to", label], ["amount", `${sol(amount)} SOL`], ["seal.army fee", `${sol(SEND_FEE)} SOL (private)`], ["visible on chain", "nothing about who, to whom or how much: only that a ring transaction happened"]] });
  await remember(sig, label, SEND_FEE);
  return { sig, label };
}

// combine private SOL notes into one (a private transfer to yourself, free: the relayer pays the gas). Ops spends at most
// 2 notes per trade, so a balance spread over many small notes is combined first
export async function consolidate(minAmount: bigint, note: (s: string) => void) {
  const w = await privateWallet();
  const utxos = [...w.balance(SOL_MINT).utxos].sort((a: any, b: any) => (BigInt(b.amount) > BigInt(a.amount) ? 1 : -1));
  const picked: any[] = []; let sum = 0n;
  for (const u of utxos as any[]) { if (picked.length >= 40 || (sum >= minAmount && picked.length >= 2)) break; picked.push(u); sum += BigInt(u.amount) }
  if (sum < minAmount) throw new Error(`your private balance is ${sol(sum)} SOL: not enough for this trade`);
  const me = kp!.toSolanaSigner(), self = kp!.shieldedAddress();
  note(`combining ${picked.length} private notes into one (private, free)…`);
  return privateTx(async fp => {
    const t = new ConfidentialTransfer(self, picked.map(u => ProofInputUtxo.fromKeypair(u, kp!)), fp);
    t.send(self, SOL_MINT, sum);
    const data = await client!.proveTransact(t.sign(kp!, assets), LocalKeys.fromKeypair(kp!, client!.proofService));
    return [await transactInstruction({ payer: payerSigner(fp), ownerSigners: [me], inputTree: client!.tree, outputTree: client!.tree, data })];
  }, note, { title: "combine private notes", lines: [["what", `${picked.length} of your private SOL notes → one note, to yourself`], ["amount", `${sol(sum)} SOL`], ["why", "an Ops trade spends at most 2 notes at once"], ["visible on chain", "only that a ring transaction happened"]] });
}

// withdraw to any public address (default: the wallet's own); free gas through the relayer
export async function withdraw(amount: bigint | null, note: (s: string) => void, toRaw?: string) {
  const to = (toRaw || "").trim() || owner;
  try { new PublicKey(to) } catch { throw new Error("not a valid Solana address") }
  const w = await privateWallet(), all = BigInt(w.balance(SOL_MINT).amount), amt = amount ?? all;
  if (amt <= 0n) throw new Error("nothing to withdraw");
  const picked = await pick(w, amt), me = kp!.toSolanaSigner(), dest = address(to);
  note("proving the withdrawal…");
  const sig = await privateTx(async fp => {
    const t = new ConfidentialTransfer(kp!.shieldedAddress(), picked.map(u => ProofInputUtxo.fromKeypair(u, kp!)), fp);
    t.withdraw(SOL_MINT, amt, WithdrawalTarget.sol({ recipient: dest }));
    const data = await client!.proveTransact(t.sign(kp!, assets), LocalKeys.fromKeypair(kp!, client!.proofService));
    return [await transactInstruction({ payer: payerSigner(fp), ownerSigners: [me], inputTree: client!.tree, outputTree: client!.tree, data, withdrawal: TransactWithdrawal.sol({ recipient: dest }) })];
  }, note, { title: "withdraw from the ring", lines: [["to (public)", to === owner ? `${to} (this wallet)` : to], ["amount", `${sol(amt)} SOL`], ["visible on chain", "the amount and this receiving address"]] });
  await remember(sig, to === owner ? "your wallet" : to);
  return sig;
}

// public SOL send to a normal address (through the user's own RPC when set: public chain only)
// "all" sends the balance minus the network fee (the account ends at 0). Solana refuses a transfer that leaves the sender, or
// creates the receiver, with 0 < balance < the rent minimum (~0.00089 SOL), so both are checked here with a clear message.
export async function sendPublic(rpc: string, to: string, amount: bigint | "all") {
  let dest: PublicKey; try { dest = new PublicKey(to) } catch { throw new Error("not a valid Solana address") }
  if (to === owner) throw new Error("that is this account's own address");
  const c = new Connection(rpc, "confirmed"), me = new PublicKey(owner);
  const [bal, destBal, rentMin, { blockhash }] = await Promise.all([c.getBalance(me), c.getBalance(dest), c.getMinimumBalanceForRentExemption(0), c.getLatestBlockhash()]);
  const build = (l: bigint) => { const t = new Transaction().add(SystemProgram.transfer({ fromPubkey: me, toPubkey: dest, lamports: Number(l) })); t.feePayer = me; t.recentBlockhash = blockhash; return t };
  const fee = BigInt((await c.getFeeForMessage(build(1n).compileMessage())).value ?? 5000);
  const have = BigInt(bal), amt = amount === "all" ? have - fee : amount, left = have - amt - fee;
  if (amt <= 0n) throw new Error(`nothing to send: the balance is ${sol(have)} SOL and the network fee is ${sol(fee)} SOL`);
  if (left < 0n) throw new Error(`not enough SOL: ${sol(have)} SOL in this account, ${sol(amt)} + ${sol(fee)} network fee needed. Use "send all" to empty it`);
  if (left > 0n && left < BigInt(rentMin)) throw new Error(`this would leave ${sol(left)} SOL, below Solana's minimum of ${sol(rentMin)} SOL for an account: send all, or leave at least ${sol(rentMin)} SOL`);
  if (destBal === 0 && amt < BigInt(rentMin)) throw new Error(`the receiver's address is empty: Solana needs at least ${sol(rentMin)} SOL sent to it`);
  const tx = build(amt);
  await review({ title: amount === "all" ? "send all SOL (public)" : "public SOL transfer", lines: [["from", owner], ["to", to], ["amount", `${sol(amt)} SOL`], ["network fee", `${sol(fee)} SOL, paid by you`], ["left in this account", `${sol(left)} SOL`], ["RPC", new URL(rpc).host]], ...legacyParts(tx) });
  tx.addSignature(new PublicKey(owner), (globalThis as any).Buffer.from(await signOwner!(tx.serializeMessage())));
  const sig = await c.sendRawTransaction(tx.serialize());
  for (let i = 0; i < 60; i++) { const st = (await c.getSignatureStatuses([sig])).value[0]; if (st?.err) throw new Error("transaction failed"); if (st?.confirmationStatus === "confirmed" || st?.confirmationStatus === "finalized") return sig; await new Promise(r => setTimeout(r, 1000)) }
  throw new Error("not confirmed after 60 s: " + sig);
}

// ---- signed requests to seal.army (names, messages): signed by the private wallet, bound to the action ----
async function ringPost(path: string, o: any) {
  const payload = JSON.stringify({ ...o, solana: kp!.toSolanaSigner().address, at: Date.now() });
  const body = JSON.stringify({ payload, signature: btoa(String.fromCharCode(...sk!.sign(new TextEncoder().encode(payload)))) });
  const r = await fetch(ORIGIN + path, { method: "POST", headers: { "content-type": "application/json" }, body });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || "refused"); return j;
}

// ---- Solflare compatibility: this private wallet's address in the Helius registry (opt-in, permanent, 0.0022 SOL) ----
export const COMPAT_FEE = 2_200_000n;
export const otherCode = () => altKp ? "ring:" + b58.enc(altKp.shieldedAddress().toBytes()) : null;   // Solflare mode: the seal.army private wallet
export async function compatInfo() {
  const me = kp!.toSolanaSigner().address, on = await isWalletRegistered({ rpc: client!, owner: address(me) } as any).catch(() => false);
  let mine = false; if (on) try { await validateRegisteredKeypair({ rpc: client!, owner: address(me), keypair: kp! } as any); mine = true } catch {}
  const ownerOn = owner && owner !== me ? await isWalletRegistered({ rpc: client!, owner: address(owner) } as any).catch(() => false) : on;
  const altMe = altKp ? altKp.toSolanaSigner().address : null;
  const altOn = altMe ? await isWalletRegistered({ rpc: client!, owner: address(altMe) } as any).catch(() => false) : false;
  return { me, mode, on, mine, ownerOn, altMe, altOn };
}
export async function enableCompat(note: (s: string) => void) {
  const me = kp!.toSolanaSigner().address;
  if (await isWalletRegistered({ rpc: client!, owner: address(me) } as any).catch(() => false)) throw new Error("this address is already registered");
  let st = (await ringPost("/api/ring/compat", { act: "compat" })).status as string;
  const feeKey = "sfFee:" + me, saved = (() => { try { return localStorage.getItem(feeKey) } catch { return null } })();
  if ((st === "none" || st === "failed") && saved) { try { st = (await ringPost("/api/ring/compat", { act: "compat", code: hex(kp!.shieldedAddress().toBytes()), feeSig: saved })).status } catch {} }
  if (st === "none" || st === "failed") {
    const info = await (await fetch(`${ORIGIN}/api/ring/info`)).json(); if (!info?.feeShielded) throw new Error("not available right now");
    await fundFromSeal(COMPAT_FEE, note);   // Solflare mode: the fee can come from the seal.army private wallet too
    const fee = ShieldedAddress.fromBytes(unhex(info.feeShielded)), w = await privateWallet(), picked = await pick(w, COMPAT_FEE), signerMe = kp!.toSolanaSigner();
    const sig = await privateTx(async fp => {
      const t = new ConfidentialTransfer(kp!.shieldedAddress(), picked.map(u => ProofInputUtxo.fromKeypair(u, kp!)), fp);
      t.send(fee, SOL_MINT, COMPAT_FEE);
      const data = await client!.proveTransact(t.sign(kp!, assets), LocalKeys.fromKeypair(kp!, client!.proofService));
      return [await transactInstruction({ payer: payerSigner(fp), ownerSigners: [signerMe], inputTree: client!.tree, outputTree: client!.tree, data })];
    }, note, { title: "Solflare compatibility (fee)", lines: [["what", `publishes ${me} in the Helius registry, so Solflare users (Private Mode) can pay it privately`], ["permanent", "it can't be undone"], ["price", "0.0022 SOL from your private balance, paid privately to seal.army"]] });
    try { localStorage.setItem(feeKey, sig) } catch {}
    st = (await ringPost("/api/ring/compat", { act: "compat", code: hex(kp!.shieldedAddress().toBytes()), feeSig: sig })).status;
  }
  note("checking the fee (up to a minute)…");
  for (let i = 0; i < 45 && !["verified", "sent", "done"].includes(st); i++) {
    await new Promise(r => setTimeout(r, 4000));
    const j = await ringPost("/api/ring/compat", { act: "compat" }); st = j.status; if (st === "failed") throw new Error(j.error || "failed");
  }
  if (st === "verified") {
    const rel = await relayer(); if (!rel) throw new Error("the relayer is busy: try again in a few minutes (your fee stays valid)");
    const tx: any = await buildRegistrationTransaction({ client: client!, owner: address(me), address: kp!.shieldedAddress(), payer: address(rel) } as any);
    if (tx) {
      await review({ title: "register in the Helius registry", lines: [["address", me], ["rent + network fee", `paid by seal.army (relayer ${rel})`]], programs: ["regy3WAeRXMYuMYxr5iK3Bf9Arr3PcxGxyzAddbiqDQ"], txB64: getBase64EncodedWireTransaction(tx) });
      const [s] = await kp!.toSolanaSigner().signTransactions([tx]);
      const r = await fetch(`${ORIGIN}/api/ring/relay`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tx: getBase64EncodedWireTransaction({ ...tx, signatures: { ...tx.signatures, ...s } }) }) });
      const j = await r.json().catch(() => ({})); if (!r.ok || !j.signature) throw new Error((j.error || "registration failed") + ": try again (your fee stays valid)");
      await client!.confirmTransaction(j.signature);
    }
  } else if (st !== "sent" && st !== "done") throw new Error("the fee is still being checked: try again in a minute (your fee stays valid)");
  for (let i = 0; i < 15 && !(await isWalletRegistered({ rpc: client!, owner: address(me) } as any).catch(() => false)); i++) await new Promise(r => setTimeout(r, 2000));
  return me;
}

// Register for Solflare: BOTH private wallets of this account, the seal.army one (KEY_MESSAGE) and the Solflare-style one (the
// main key, Helius standard), in one go: 0.0035 SOL for the pair (0.0022 if only one is still missing), paid from whichever of the
// two has the funds (moved between them first if needed). mainSecret: needed only in seal.army mode (to build the Solflare-style wallet).
export const COMPAT_PAIR_FEE = 3_500_000n;
type Keys = { k: ShieldedKeypair; s: SigningKey };
async function postAs(x: Keys, path: string, o: any) {
  const payload = JSON.stringify({ ...o, solana: x.k.toSolanaSigner().address, at: Date.now() });
  const body = JSON.stringify({ payload, signature: btoa(String.fromCharCode(...x.s.sign(new TextEncoder().encode(payload)))) });
  const r = await fetch(ORIGIN + path, { method: "POST", headers: { "content-type": "application/json" }, body });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || "refused"); return j;
}
async function spendFrom(x: Keys, to: ShieldedAddress, amt: bigint, note: (s: string) => void, what: Review) {
  const w = await privateWallet(x.k), picked = await pick(w, amt), me = x.k.toSolanaSigner();
  return privateTx(async fp => {
    const t = new ConfidentialTransfer(x.k.shieldedAddress(), picked.map(u => ProofInputUtxo.fromKeypair(u, x.k)), fp);
    t.send(to, SOL_MINT, amt);
    const data = await client!.proveTransact(t.sign(x.k, assets), LocalKeys.fromKeypair(x.k, client!.proofService));
    return [await transactInstruction({ payer: fp === me.address ? me : payerSigner(fp), ownerSigners: [me], inputTree: client!.tree, outputTree: client!.tree, data })];
  }, note, what);
}
const regd = (a: string) => isWalletRegistered({ rpc: client!, owner: address(a) } as any).catch(() => false);
export async function solflareStatus() {   // both private wallets: registered?
  const sealAddr = (mode === "seal" ? kp! : altKp!).toSolanaSigner().address, sfAddr = owner;
  const [sealOn, sfOn] = await Promise.all([regd(sealAddr), regd(sfAddr)]);
  return { sealAddr, sfAddr, sealOn, sfOn, missing: (sealOn ? 0 : 1) + (sfOn ? 0 : 1) };
}
export async function registerForSolflare(note: (s: string) => void, mainSecret?: Uint8Array) {
  const seal: Keys = mode === "seal" ? { k: kp!, s: sk! } : { k: altKp!, s: altSk! };
  let sf: Keys;
  if (mode === "solflare") sf = { k: kp!, s: sk! };
  else { if (!mainSecret) throw new Error("unlock first"); try { const s2 = SigningKey.fromEd25519Bytes(mainSecret.slice() as Bytes32); sf = { k: ShieldedKeypair.fromKeypair(s2), s: s2 } } finally { mainSecret.fill(0) } }
  if (sf.k.toSolanaSigner().address !== owner) throw new Error("key mismatch");
  const todo: Keys[] = []; for (const x of [seal, sf]) if (!(await regd(x.k.toSolanaSigner().address))) todo.push(x);
  if (!todo.length) return 0;
  const addr = (x: Keys) => x.k.toSolanaSigner().address, codeOf = (x: Keys) => hex(x.k.shieldedAddress().toBytes());
  const pair = todo.length === 2, price = pair ? COMPAT_PAIR_FEE : COMPAT_FEE;
  let sts = await Promise.all(todo.map(x => postAs(x, "/api/ring/compat", { act: "compat" }).then(j => j.status as string)));
  const feeKey = "sfFee2:" + todo.map(addr).join(",");
  if (sts.some(st => st === "none" || st === "failed")) {
    let feeSig = (() => { try { return localStorage.getItem(feeKey) } catch { return null } })();
    if (!feeSig) {
      const info = await (await fetch(`${ORIGIN}/api/ring/info`)).json(); if (!info?.feeShielded) throw new Error("not available right now");
      const fee = ShieldedAddress.fromBytes(unhex(info.feeShielded));
      const bal = async (x: Keys) => BigInt((await privateWallet(x.k)).balance(SOL_MINT).amount);
      // the fee must come from a wallet being registered: the one with enough SOL, else move the gap from your other private wallet
      let payer: Keys | null = null; for (const x of todo) if ((await bal(x)) >= price) { payer = x; break }
      if (!payer) {
        const other = [seal, sf].find(x => !todo.includes(x)) ?? (todo[0] === seal ? sf : seal), to = todo[0];
        const gap = price - (await bal(to));
        if ((await bal(other)) < gap) throw new Error(`you need ${sol(price)} SOL in your private balance`);
        note(`moving ${sol(gap)} SOL between your private wallets…`);
        await spendFrom(other, to.k.shieldedAddress(), gap, note, { title: "move between your private wallets", lines: [["from", addr(other)], ["to", addr(to)], ["amount", `${sol(gap)} SOL`], ["seal.army fee", "none"]] });
        for (let i = 0; i < 15 && (await bal(to)) < price; i++) await new Promise(r => setTimeout(r, 2000));
        payer = to;
      }
      feeSig = await spendFrom(payer, fee, price, note, { title: "register for Solflare (fee)", lines: [["registers", todo.map(addr).join(" + ")], ["permanent", "it can't be undone"], ["price", `${sol(price)} SOL from your private balance, paid privately to seal.army`]] });
      try { localStorage.setItem(feeKey, feeSig) } catch {}
    }
    sts = await Promise.all(todo.map((x, i) => postAs(x, "/api/ring/compat", { act: "compat", code: codeOf(x), feeSig, ...(pair ? { pair: addr(todo[1 - i]) } : {}) }).then(j => j.status as string)));
  }
  note("checking the fee (up to a minute)…");
  for (let i = 0; i < 45 && sts.some(st => !["verified", "sent", "done"].includes(st)); i++) {
    await new Promise(r => setTimeout(r, 4000));
    sts = await Promise.all(todo.map(x => postAs(x, "/api/ring/compat", { act: "compat" }).then(j => { if (j.status === "failed") throw new Error(j.error || "failed"); return j.status as string })));
  }
  const rel = await relayer(); if (!rel) throw new Error("the relayer is busy: try again in a few minutes (your fee stays valid)");
  for (let i = 0; i < todo.length; i++) {
    if (sts[i] !== "verified") continue;
    const x = todo[i], tx: any = await buildRegistrationTransaction({ client: client!, owner: address(addr(x)), address: x.k.shieldedAddress(), payer: address(rel) } as any);
    if (!tx) continue;
    await review({ title: "register in the Helius registry", lines: [["address", addr(x)], ["wallet", x === seal ? "your seal.army private wallet" : "your Solflare-style private wallet (this address)"], ["rent + network fee", `paid by seal.army (relayer ${rel})`]], programs: ["regy3WAeRXMYuMYxr5iK3Bf9Arr3PcxGxyzAddbiqDQ"], txB64: getBase64EncodedWireTransaction(tx) });
    const [sg] = await x.k.toSolanaSigner().signTransactions([tx]);
    const r = await fetch(`${ORIGIN}/api/ring/relay`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tx: getBase64EncodedWireTransaction({ ...tx, signatures: { ...tx.signatures, ...sg } }) }) });
    const j = await r.json().catch(() => ({})); if (!r.ok || !j.signature) throw new Error((j.error || "registration failed") + ": try again (your fee stays valid)");
    await client!.confirmTransaction(j.signature);
  }
  for (let i = 0; i < 15 && !(await Promise.all(todo.map(x => regd(addr(x))))).every(Boolean); i++) await new Promise(r => setTimeout(r, 2000));
  try { localStorage.removeItem(feeKey) } catch {}
  return todo.length;
}

// ---- .ring names ----
export const NAME_OK = (n: string) => NAME_RE.test(n) && n.length >= 4;
export async function nameStatus(n: string) { return (await fetch(`${ORIGIN}/api/ring/name?n=${encodeURIComponent(n)}`)).json() }
export async function myNames(): Promise<{ name: string; status: string; error?: string; main?: boolean }[]> { return (await ringPost("/api/ring/mine", { act: "mine" })).names || [] }
// the direct price (0.1 SOL now) or the ring call: the server says the real fee when it holds the name
export async function namePrice() { const cs = await (await fetch(`${ORIGIN}/api/call/state`)).json().catch(() => null); return { closed: !!(cs?.regClosed && !cs?.directFee), fee: cs?.directFee ? BigInt(Math.round(cs.directFee * 1e9)) : 1_000_000n, call: !!cs?.regClosed } }
export async function registerName(n: string, note: (s: string) => void) {
  if (!NAME_OK(n)) throw new Error("a name is 4–20 characters: a–z, 0–9 and - (not first or last)");
  // check again right before anything is held or paid: only a free name goes ahead
  const st = await nameStatus(n);
  if (st.status !== "free") throw new Error(`${n}.ring is ${st.status === "active" ? "taken" : st.status === "reserved" ? "reserved by seal.army" : st.status === "auction" ? "up for auction" : st.status === "pending" ? "being registered right now" : "not available"}: nothing was paid`);
  const code = hex(kp!.shieldedAddress().toBytes());
  const info = await (await fetch(`${ORIGIN}/api/ring/info`)).json(); if (!info?.feeShielded) throw new Error("names are not available right now");
  const hr = await ringPost("/api/ring/register", { act: "register", name: n, code });   // holds the name for 10 min and says the fee
  const fee = BigInt(hr?.fee || 1_000_000n);
  const w = await privateWallet(), have = BigInt(w.balance(SOL_MINT).amount);
  if (have < fee) throw new Error(`the ${sol(fee)} SOL fee is paid from your private balance: deposit first (you have ${sol(have)})`);
  const picked = await pick(w, fee), me = kp!.toSolanaSigner(), feeTo = ShieldedAddress.fromBytes(unhex(info.feeShielded));
  note("proving the private fee payment…");
  const sig = await privateTx(async fp => {
    const t = new ConfidentialTransfer(kp!.shieldedAddress(), picked.map(u => ProofInputUtxo.fromKeypair(u, kp!)), fp);
    t.send(feeTo, SOL_MINT, fee);
    const data = await client!.proveTransact(t.sign(kp!, assets), LocalKeys.fromKeypair(kp!, client!.proofService));
    return [await transactInstruction({ payer: payerSigner(fp), ownerSigners: [me], inputTree: client!.tree, outputTree: client!.tree, data })];
  }, note, { title: `register ${n}.ring`, lines: [["name", `${n}.ring`], ["fee", `${sol(fee)} SOL, paid privately to seal.army`], ["points to", "your private receive code"]] });
  await remember(sig, `seal.army: ${n}.ring name`);
  await ringPost("/api/ring/register", { act: "register", name: n, code, feeSig: sig });
  note(`fee paid, confirming ${n}.ring…`);
  for (let i = 0; i < 30; i++) {
    await new Promise(x => setTimeout(x, 4000));
    const st = await nameStatus(n);
    if (st.status === "active") { if (st.code !== code) throw new Error(`${n}.ring went to someone else`); return }
  }
  throw new Error("not confirmed yet: it shows under your names once it is (usually within a minute)");
}
export async function releaseName(n: string) { await ringPost("/api/ring/release", { act: "release", name: n }) }
// give a name to another private wallet: only to a ring: receive code, never a public address or another .ring name
export function transferTarget(raw: string): { code: string; ring: string } {
  const s = raw.trim();
  if (!/^ring:/i.test(s)) throw new Error("a name can only go to a ring: receive code (a private address)");
  let a: ShieldedAddress; try { a = ShieldedAddress.fromBytes(b58.dec(s.slice(5).trim())) } catch { throw new Error("that ring: code is not valid") }
  const code = hex(a.toBytes());
  if (code === hex(kp!.shieldedAddress().toBytes())) throw new Error("that is your own receive code");
  return { code, ring: "ring:" + b58.enc(a.toBytes()) };
}
export async function transferName(n: string, code: string) { await ringPost("/api/ring/transfer", { act: "transfer", name: n, code }) }
// the main name: the one people you message see (the only one); "" = none picked, all names show
export async function setMainName(n: string) { await ringPost("/api/ring/main", { act: "main", name: n }) }

// ---- private messages: same protocol as seal.army (X25519 + HKDF-SHA256 + AES-256-GCM); seal.army stores ciphertext only ----
const msgKeys = new Map<string, Promise<CryptoKey>>();
const te = new TextEncoder(), td = new TextDecoder();
const b64s = (b: Uint8Array) => btoa(String.fromCharCode(...b)), unb64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
export const myMsgAddress = () => kp!.toSolanaSigner().address;
function msgKey(peer: string) {
  let k = msgKeys.get(peer);
  if (!k) {
    const me = myMsgAddress();
    k = (async () => {
      const shared = x25519.getSharedSecret(msgX!, ed25519.utils.toMontgomery(b58.dec(peer)));
      const base = await crypto.subtle.importKey("raw", shared as BufferSource, "HKDF", false, ["deriveKey"]); shared.fill(0);
      return crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: te.encode([me, peer].sort().join("|")), info: te.encode("seal.army msg v1") }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    })();
    msgKeys.set(peer, k);
  }
  return k;
}
export async function resolvePeer(raw: string) { const r = await resolveRecipient(raw); const peer = r.to.solanaAddress(); if (peer === myMsgAddress()) throw new Error("that's your own private wallet"); return { peer, label: r.label } }
export async function inbox(): Promise<{ unread: number; peers: any[] }> { return ringPost("/api/msg/inbox", { act: "msg-inbox" }) }
export async function thread(peer: string) {
  const j = await ringPost("/api/msg/thread", { act: "msg-thread", peer }), me = myMsgAddress();
  const messages = await Promise.all((j.messages || []).map(async (m: any) => {
    const from = m.mine ? me : peer, to = m.mine ? peer : me;
    try { const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(m.iv), additionalData: te.encode(`${from}>${to}|${m.id}`) }, await msgKey(peer), unb64(m.ct)); return { ...m, text: String(JSON.parse(td.decode(pt)).t ?? "") } }
    catch { return { ...m, text: null } }
  }));
  return { ...j, messages };
}
export async function sendMessage(peer: string, text: string) {
  const id = hex(crypto.getRandomValues(new Uint8Array(16))), iv = crypto.getRandomValues(new Uint8Array(12)), me = myMsgAddress();
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: te.encode(`${me}>${peer}|${id}`) }, await msgKey(peer), te.encode(JSON.stringify({ t: text }))));
  await ringPost("/api/msg/send", { act: "msg-send", to: peer, id, iv: b64s(iv), ct: b64s(ct) });
}
export async function block(peer: string, on: boolean) { await ringPost("/api/msg/block", { act: "msg-block", peer, on }) }
/** delete my data on seal.army: this wallet's inbox and every message it sent (the other side keeps only its own).
 *  With a peer: only that conversation, which is then cleared for this wallet. */
export async function deleteMyMessages(peer?: string): Promise<{ threads: number; messages: number }> { return ringPost("/api/msg/delete", { act: "msg-delete", ...(peer ? { peer } : {}) }) }

// ---- sealed auctions: list, detail, sealed bid (a private transfer to the auction's escrow, then the signed bid record) ----
export const AUC_MIN_BID = 10_000_000n;
export async function auctions(): Promise<any[]> { const j = await (await fetch(`${ORIGIN}/api/auctions`)).json(); return j.auctions || [] }
export async function auction(id: string) { const r = await fetch(`${ORIGIN}/api/auction?a=${encodeURIComponent(id)}`); if (!r.ok) throw new Error("auction not found"); return r.json() }
export const img = (u: string | null | undefined) => !u ? "" : u.startsWith("/") ? ORIGIN + u : /^https:\/\//.test(u) ? `${ORIGIN}/api/auction/img?u=${encodeURIComponent(u)}` : "";
async function submitBid(rec: any) {
  let res: Response | null = null;
  for (let a = 0; a < 8; a++) { res = await fetch(ORIGIN + rec.url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ payload: rec.payload, signature: rec.signature }) }); if (res.ok || res.status !== 400) break; await new Promise(x => setTimeout(x, 3000)) }
  const j = await res!.json().catch(() => ({}));
  if (res!.ok || j.error === "already recorded") return;
  throw new Error(j.error || "bid not recorded");
}
// bids not yet recorded by the auction service are kept on this device and retried
const PEND = "pendingBids";
async function pendings(): Promise<Record<string, any>> { return (await chrome.storage.local.get(PEND))[PEND] || {} }
async function setPending(sig: string, rec: any | null) { const p = await pendings(); if (rec) p[sig] = rec; else delete p[sig]; await chrome.storage.local.set({ [PEND]: p }) }
export async function retryPendingBids() { for (const [sig, rec] of Object.entries(await pendings())) { try { await submitBid(rec); await setPending(sig, null) } catch (e: any) { if (/closed|not found|409/.test(String(e?.message))) await setPending(sig, null) } } }
export async function bidAuction(id: string, amount: bigint, note: (s: string) => void) {
  if (amount < AUC_MIN_BID) throw new Error(`minimum bid is ${sol(AUC_MIN_BID)} SOL`);
  const a = await auction(id);
  if (a.status !== "live" || Date.now() > Date.parse(a.closesAt) - 10_000) throw new Error("bidding has closed for this auction");
  const w = await privateWallet(), have = BigInt(w.balance(SOL_MINT).amount);
  if (have < amount) throw new Error(`your private balance is ${sol(have)} SOL: deposit first (private tab)`);
  const picked = await pick(w, amount), me = kp!.toSolanaSigner(), escrow = ShieldedAddress.fromBytes(unhex(a.escrowShielded));
  // bids pay their own gas (the auction service matches each bid to its transaction): top up the private wallet's gas if empty
  const gas = BigInt(await conn.getBalance(new PublicKey(me.address)));
  if (gas < 20_000n) { note("topping up gas for the bid (0.003 SOL, stays yours)"); await publicPay(me.address, 3_000_000n - gas, undefined, "gas top-up for your private wallet (stays yours)") }
  note("proving the sealed bid…");
  const t = new ConfidentialTransfer(kp!.shieldedAddress(), picked.map(u => ProofInputUtxo.fromKeypair(u, kp!)), me.address);
  t.send(escrow, SOL_MINT, amount);
  const data = await client!.proveTransact(t.sign(kp!, assets), LocalKeys.fromKeypair(kp!, client!.proofService));
  const ix = await transactInstruction({ payer: me, ownerSigners: [me], inputTree: client!.tree, outputTree: client!.tree, data });
  const sig = await sendTx(me, [ix], false, { title: `sealed bid: ${a.title}`, lines: [["auction", a.title], ["your bid", `${sol(amount)} SOL (sealed: nobody sees the amount)`], ["paid from", "your private balance"], ["visible on chain", "only that your private wallet sent something to the auction escrow"], ["closes", new Date(a.closesAt).toISOString().slice(0, 16).replace("T", " ") + " UTC"]] });
  await remember(sig, `sealed bid: ${a.title}`);
  const payload = JSON.stringify({ auction: a.id, sig, payout: owner, solana: me.address, shielded: hex(kp!.shieldedAddress().toBytes()) });
  const rec = { url: "/api/auction/bid", payload, signature: btoa(String.fromCharCode(...sk!.sign(new TextEncoder().encode(payload)))) };
  await setPending(sig, rec);
  try { await submitBid(rec); await setPending(sig, null) } catch (e: any) { throw new Error(`bid sent but not recorded yet (${e.message}): the wallet retries it automatically`) }
  return sig;
}

// ---- tokens: public (your wallet) and private (inside the ring) ----
export const TOKEN_PROGRAMS = ["TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"];
const ATA_PROGRAM = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
const ataOf = (o: PublicKey, mint: PublicKey, prog: PublicKey) => PublicKey.findProgramAddressSync([o.toBuffer(), prog.toBuffer(), mint.toBuffer()], ATA_PROGRAM)[0];
const u64le = (v: bigint) => { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, v, true); return [...b] };
export type Tok = { mint: string; program: string; account?: string; amount: bigint; decimals: number; symbol: string; name: string; image: string; block?: string; warn?: string };
const meta = new Map<string, { decimals: number; symbol: string; name: string; image: string }>();
async function metaOf(mints: string[]) {
  const need = [...new Set(mints)].filter(m => !meta.has(m)); if (!need.length) return;
  const infos = await conn.getMultipleParsedAccounts(need.map(m => new PublicKey(m)));
  let names: any[] = []; try { names = (await (await fetch(`${ORIGIN}/rpc`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getAssetBatch", params: { ids: need } }) })).json()).result || [] } catch {}
  need.forEach((m, i) => { const a = names.find((z: any) => z?.id === m), im = a?.content?.links?.image || a?.content?.files?.[0]?.uri; meta.set(m, { decimals: (infos.value[i]?.data as any)?.parsed?.info?.decimals ?? 0, symbol: a?.content?.metadata?.symbol || "", name: a?.content?.metadata?.name || "", image: typeof im === "string" && /^https:\/\//.test(im) ? `${ORIGIN}/api/auction/img?u=${encodeURIComponent(im)}` : "" }) });
}
export const tokAmount = (v: bigint, d: number) => { const s = v.toString().padStart(d + 1, "0"), i = s.slice(0, s.length - d), f = d ? s.slice(-d).replace(/0+$/, "") : ""; return Number(i).toLocaleString("en") + (f ? "." + f : "") };
export const tokRaw = (s: string, d: number) => { const v = String(s).trim(); if (!/^\d+(\.\d+)?$/.test(v)) throw new Error("enter an amount"); const [a, b = ""] = v.split("."); if (b.length > d) throw new Error(`at most ${d} decimals`); return BigInt(a) * 10n ** BigInt(d) + BigInt((b + "0".repeat(d)).slice(0, d) || "0") };
export async function publicTokens(rpc: string): Promise<Tok[]> {
  const c = new Connection(rpc, "confirmed"), all: Tok[] = [];
  for (const prog of TOKEN_PROGRAMS) for (const x of (await c.getParsedTokenAccountsByOwner(new PublicKey(owner), { programId: new PublicKey(prog) })).value) {
    const i = (x.account.data as any).parsed.info; if (i.tokenAmount.amount === "0") continue;
    all.push({ account: x.pubkey.toBase58(), mint: i.mint, program: prog, amount: BigInt(i.tokenAmount.amount), decimals: i.tokenAmount.decimals, symbol: "", name: "", image: "", ...(i.state === "frozen" ? { block: "frozen account" } : {}) });
  }
  await metaOf(all.map(t => t.mint));
  // the ring refuses some token types: mark them (same rules as seal.army)
  const infos = all.length ? await conn.getMultipleParsedAccounts(all.map(t => new PublicKey(t.mint))) : { value: [] as any[] };
  all.forEach((t, k) => {
    const m = meta.get(t.mint)!; t.symbol = m.symbol; t.name = m.name; t.image = m.image;
    const ext: any[] = (infos.value[k]?.data as any)?.parsed?.info?.extensions || [], has = (n: string) => ext.find(e => e.extension === n);
    if (has("nonTransferable")) t.block = "non-transferable";
    else if (has("defaultAccountState")?.state?.accountState === "frozen") t.block = "permissioned token";
    else if (has("transferHook")?.state?.programId) t.block = "has a transfer hook (the ring refuses it)";
    else if (has("confidentialTransferMint")) t.block = "confidential-transfer token";
    else if (has("permanentDelegate")?.state?.delegate) t.warn = "the issuer can move or burn this token at any time, even in the ring";
  });
  return all;
}
export async function privateTokens(): Promise<Tok[]> {
  const w = await privateWallet(), list = (w.balances() as any[]).filter(x => x.mint !== SOL_MINT && BigInt(x.amount) > 0n);
  await metaOf(list.map(x => x.mint));
  return list.map(x => { const m = meta.get(x.mint)!; return { mint: x.mint, program: "", amount: BigInt(x.amount), decimals: m.decimals, symbol: m.symbol, name: m.name, image: m.image } });
}
// public token send: creates the receiver's token account if needed (you pay its ~0.002 SOL rent, like Phantom)
export async function sendPublicToken(rpc: string, t: Tok, to: string, raw: bigint) {
  let dest: PublicKey; try { dest = new PublicKey(to) } catch { throw new Error("not a valid Solana address") }
  if (raw <= 0n || raw > t.amount) throw new Error(`you hold ${tokAmount(t.amount, t.decimals)} ${t.symbol || "tokens"}`);
  const c = new Connection(rpc, "confirmed"), me = new PublicKey(owner), mint = new PublicKey(t.mint), prog = new PublicKey(t.program), destAta = ataOf(dest, mint, prog);
  const tx = new Transaction();
  tx.add({ programId: ATA_PROGRAM, keys: [{ pubkey: me, isSigner: true, isWritable: true }, { pubkey: destAta, isSigner: false, isWritable: true }, { pubkey: dest, isSigner: false, isWritable: false }, { pubkey: mint, isSigner: false, isWritable: false }, { pubkey: SystemProgram.programId, isSigner: false, isWritable: false }, { pubkey: prog, isSigner: false, isWritable: false }], data: (globalThis as any).Buffer.from([1]) } as any);
  tx.add({ programId: prog, keys: [{ pubkey: new PublicKey(t.account!), isSigner: false, isWritable: true }, { pubkey: mint, isSigner: false, isWritable: false }, { pubkey: destAta, isSigner: false, isWritable: true }, { pubkey: me, isSigner: true, isWritable: false }], data: (globalThis as any).Buffer.from([12, ...u64le(raw), t.decimals]) } as any);
  tx.feePayer = me; tx.recentBlockhash = (await c.getLatestBlockhash()).blockhash;
  await review({ title: "public token transfer", lines: [["token", `${t.name || t.symbol || t.mint} (${t.mint})`], ["amount", `${tokAmount(raw, t.decimals)} ${t.symbol}`], ["from", owner], ["to", to], ["network fee", "~0.000005 SOL + ~0.002 SOL rent if the receiver has no account for this token"], ["RPC", new URL(rpc).host]], ...legacyParts(tx) });
  tx.addSignature(me, (globalThis as any).Buffer.from(await signOwner!(tx.serializeMessage())));
  const sig = await c.sendRawTransaction(tx.serialize());
  for (let i = 0; i < 60; i++) { const st = (await c.getSignatureStatuses([sig])).value[0]; if (st?.err) throw new Error("transaction failed"); if (st?.confirmationStatus === "confirmed" || st?.confirmationStatus === "finalized") return sig; await new Promise(r => setTimeout(r, 1000)) }
  throw new Error("not confirmed after 60 s: " + sig);
}
// token deposit through the platform (0.001 SOL fee, the whole token amount is credited), same as seal.army
export async function depositToken(t: Tok, raw: bigint, note: (s: string) => void) {
  if (t.block) throw new Error(`this token can't go into the ring: ${t.block}`);
  if (raw <= 0n || raw > t.amount) throw new Error(`you hold ${tokAmount(t.amount, t.decimals)} ${t.symbol || "tokens"}`);
  const p = (await (await fetch(`${ORIGIN}/api/sales`)).json()).platform; if (!p?.platform) throw new Error("deposits are not available right now");
  const bal = async () => { try { return BigInt((await privateWallet()).balance(t.mint as Address).amount) } catch { return 0n } };
  const before = await bal();
  const me = new PublicKey(owner), plat = new PublicKey(p.platform), mint = new PublicKey(t.mint), prog = new PublicKey(t.program), dest = ataOf(plat, mint, prog);
  const tx = new Transaction();
  tx.add(SystemProgram.transfer({ fromPubkey: me, toPubkey: plat, lamports: 1_000_000 }));
  tx.add({ programId: ATA_PROGRAM, keys: [{ pubkey: me, isSigner: true, isWritable: true }, { pubkey: dest, isSigner: false, isWritable: true }, { pubkey: plat, isSigner: false, isWritable: false }, { pubkey: mint, isSigner: false, isWritable: false }, { pubkey: SystemProgram.programId, isSigner: false, isWritable: false }, { pubkey: prog, isSigner: false, isWritable: false }], data: (globalThis as any).Buffer.from([1]) } as any);
  tx.add({ programId: prog, keys: [{ pubkey: new PublicKey(t.account!), isSigner: false, isWritable: true }, { pubkey: mint, isSigner: false, isWritable: false }, { pubkey: dest, isSigner: false, isWritable: true }, { pubkey: me, isSigner: true, isWritable: false }], data: (globalThis as any).Buffer.from([12, ...u64le(raw), t.decimals]) } as any);
  tx.add({ programId: new PublicKey(MEMO), keys: [], data: (globalThis as any).Buffer.from("sealed:" + hex(kp!.shieldedAddress().toBytes()), "utf8") } as any);
  tx.feePayer = me; tx.recentBlockhash = (await conn.getLatestBlockhash()).blockhash;
  await review({ title: "deposit a token into the ring", lines: [["token", `${t.name || t.symbol || t.mint} (${t.mint})`], ["amount", `${tokAmount(raw, t.decimals)} ${t.symbol} (all credited privately)`], ["fee", "0.001 SOL to the seal.army platform"], ["visible on chain", "your wallet sent this token to the platform (deposits are public)"], ...(t.warn ? [["⚠ warning", t.warn] as [string, string]] : [])], ...legacyParts(tx) });
  tx.addSignature(me, (globalThis as any).Buffer.from(await signOwner!(tx.serializeMessage())));
  const sig = await conn.sendRawTransaction(tx.serialize());
  for (let i = 0; i < 60; i++) { const st = (await conn.getSignatureStatuses([sig])).value[0]; if (st?.err) throw new Error("transaction failed"); if (st?.confirmationStatus === "confirmed" || st?.confirmationStatus === "finalized") break; await new Promise(r => setTimeout(r, 1000)) }
  note("sent to the platform, waiting for the private credit…");
  for (let i = 0; i < 24; i++) { await new Promise(r => setTimeout(r, 5000)); const now = await bal(); if (now > before) return now - before }
  throw new Error("not credited yet after 2 min: it will show up shortly");
}
// private token send: the token to the recipient, then the 0.001 SOL send fee (two private transactions, free gas)
export async function sendPrivateToken(t: Tok, toRaw: string, raw: bigint, note: (s: string) => void) {
  const { to, label } = await resolveRecipient(toRaw);
  const info = await (await fetch(`${ORIGIN}/api/ring/info`)).json(); if (!info?.feeShielded) throw new Error("private sends are not available right now");
  const fee = ShieldedAddress.fromBytes(unhex(info.feeShielded));
  const w = await privateWallet(), b = w.balance(t.mint as Address), solHave = BigInt(w.balance(SOL_MINT).amount);
  if (raw <= 0n || raw > BigInt(b.amount)) throw new Error(`your private balance has ${tokAmount(BigInt(b.amount), t.decimals)} ${t.symbol}`);
  if (solHave < SEND_FEE) throw new Error("the 0.001 SOL send fee is paid from your private SOL: deposit a little SOL first");
  try { (assets as any).register(b.assetId, t.mint) } catch {}
  const me = kp!.toSolanaSigner();
  const utx = [...b.utxos].sort((x: any, y: any) => (y.amount > x.amount ? 1 : -1)) as any[], picked: any[] = []; let sum = 0n;
  for (const u of utx) { if (sum >= raw) break; picked.push(u); sum += BigInt(u.amount) }
  note(`proving the private token transfer to ${label}…`);
  const sig = await privateTx(async fp => {
    const tr = new ConfidentialTransfer(kp!.shieldedAddress(), picked.map(u => ProofInputUtxo.fromKeypair(u, kp!)), fp);
    tr.send(to, t.mint as Address, raw);
    const data = await client!.proveTransact(tr.sign(kp!, assets), LocalKeys.fromKeypair(kp!, client!.proofService));
    return [await transactInstruction({ payer: payerSigner(fp), ownerSigners: [me], inputTree: client!.tree, outputTree: client!.tree, data })];
  }, note, { title: "private token send", lines: [["to", label], ["token", `${t.name || t.symbol} (${t.mint})`], ["amount", `${tokAmount(raw, t.decimals)} ${t.symbol}`], ["next", "a second small transaction pays the 0.001 SOL send fee"], ["visible on chain", "nothing about who, to whom, which token or how much"]] });
  const w2 = await privateWallet(), feePick = await pick(w2, SEND_FEE);
  await remember(sig, label);
  note("paying the 0.001 SOL send fee privately…");
  const feeSig = await privateTx(async fp => {
    const tr = new ConfidentialTransfer(kp!.shieldedAddress(), feePick.map(u => ProofInputUtxo.fromKeypair(u, kp!)), fp);
    tr.send(fee, SOL_MINT, SEND_FEE);
    const data = await client!.proveTransact(tr.sign(kp!, assets), LocalKeys.fromKeypair(kp!, client!.proofService));
    return [await transactInstruction({ payer: payerSigner(fp), ownerSigners: [me], inputTree: client!.tree, outputTree: client!.tree, data })];
  }, note, { title: "send fee", lines: [["fee", `${sol(SEND_FEE)} SOL to seal.army (private)`], ["for", `the token send to ${label}`]] });
  await remember(feeSig, `seal.army: send fee (token send to ${label})`);
  return { sig, label };
}
// token withdrawal to your public wallet: may create your token account (~0.002 SOL rent), so it pays its own gas
export async function withdrawToken(t: Tok, raw: bigint | null, note: (s: string) => void) {
  const w = await privateWallet(), b = w.balance(t.mint as Address), amount = raw ?? BigInt(b.amount);
  if (amount <= 0n || amount > BigInt(b.amount)) throw new Error(`your private balance has ${tokAmount(BigInt(b.amount), t.decimals)} ${t.symbol}`);
  try { (assets as any).register(b.assetId, t.mint) } catch {}
  const me = kp!.toSolanaSigner(), gas = BigInt(await conn.getBalance(new PublicKey(me.address)));
  if (gas < 2_500_000n) { note("a token withdrawal may create your token account (~0.002 SOL rent): topping up gas first"); await publicPay(me.address, 3_000_000n - gas, undefined, "gas top-up for your private wallet (stays yours)") }
  const prog = (await conn.getAccountInfo(new PublicKey(t.mint)))!.owner.toBase58() as Address;
  note("proving the token withdrawal…");
  const built = await buildWithdrawalTransaction({ client: client!, wallet: w, keys: LocalKeys.fromKeypair(kp!, client!.proofService), feePayer: me.address, recipient: address(owner), asset: t.mint as Address, amount, splTokenProgram: prog } as any);
  const signed: any = await signTransactionWithSigners([me], built as any);
  const cm: any = getCompiledTransactionMessageDecoder().decode(signed.messageBytes), accts: string[] = cm.staticAccounts || [];
  const progs = cm.instructionHeaders ? cm.instructionHeaders.map((h: any) => accts[h.programAccountIndex]) : (cm.instructions || []).map((i: any) => accts[i.programAddressIndex]);
  const wire = b64(new Uint8Array(getTransactionEncoder().encode(signed)));
  await review({ title: "withdraw a token from the ring", lines: [["token", `${t.name || t.symbol} (${t.mint})`], ["amount", `${tokAmount(amount, t.decimals)} ${t.symbol}`], ["to (public)", owner], ["network fee", `paid from your private wallet's gas (${me.address})`], ["visible on chain", "the token, the amount and this receiving address"]], programs: [...new Set(progs as string[])], accounts: accts, messageB64: b64(new Uint8Array(signed.messageBytes)), txB64: wire });
  const sig = await client!.solanaRpc.sendTransaction(wire as any, { encoding: "base64" }).send();
  await client!.confirmTransaction(sig as any);
  await remember(sig, "your wallet");
  return sig;
}

// ---- USD values: prices come from seal.army (DexScreener, cached there 60 s), so the user's IP and holdings never reach a price service
// (the ring's SOL_MINT is the system program id 111…1, not wrapped SOL: SOL is priced as wSOL)
const WSOL = "So11111111111111111111111111111111111111112";
export async function usdPrices(mints: string[]): Promise<Record<string, number | null>> {
  const all = [...new Set(mints.map(m => (m === "SOL" || m === SOL_MINT ? WSOL : m)))], out: Record<string, number | null> = {};
  for (let i = 0; i < all.length; i += 30) { try { Object.assign(out, (await (await fetch(`${ORIGIN}/api/term/prices?mints=${all.slice(i, i + 30).join(",")}`)).json()).usd || {}) } catch {} }
  if (out[WSOL] !== undefined) { out.SOL = out[WSOL]; out[SOL_MINT] = out[WSOL] }
  return out;
}
export const usdOf = (raw: bigint, decimals: number, price?: number | null) => (price == null ? null : (Number(raw) / 10 ** decimals) * price);
export const fmtUsd = (v: number | null | undefined) => (v == null ? "" : v >= 1 ? "$" + v.toLocaleString("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : v >= 0.01 ? "$" + v.toFixed(2) : v > 0 ? "<$0.01" : "$0.00");

// ---- history: what this private wallet sent and received ----
// Rebuilt from the chain with this wallet's own keys by the same sync as the balance (no extra calls, nothing stored on seal.army).
// The chain doesn't say who a send went to when it also paid the seal.army fee, so the wallet remembers that itself, on this
// device only: {signature: {to, fee}} in chrome.storage.local. Sends made before 0.14.1 (or on another device) show no name.
const SENT = "ringSent";
async function remember(sig: string, to: string, fee = 0n) {
  try { const all = (await chrome.storage.local.get(SENT))[SENT] || {}; all[sig] = { to, ...(fee ? { fee: String(fee) } : {}) }; await chrome.storage.local.set({ [SENT]: all }) } catch {}
}
export type HistRow = { sig: string; slot: bigint; kind: "deposit" | "sent" | "received" | "withdrawn"; mint: string; amount: bigint; fee: bigint; decimals: number; symbol: string; to: string };
export async function history(): Promise<HistRow[]> {
  const w = await privateWallet();
  // splits, merges and transfers to yourself only move notes around inside the wallet: left out
  const rows = (w.privateTransactions() as any[]).filter(t => t.direction !== "selfTransfer" && ["deposit", "privateTransfer", "publicWithdrawal"].includes(t.kind));
  await metaOf(rows.map(t => String(t.asset)).filter(m => m !== SOL_MINT)).catch(() => {});
  const sent = (await chrome.storage.local.get(SENT))[SENT] || {};
  return rows.map(t => {
    const sig = String(t.id.signature), mine = sent[sig], m = String(t.asset) === SOL_MINT ? { decimals: 9, symbol: "SOL" } : meta.get(String(t.asset)) || { decimals: 0, symbol: "" };
    const kind = t.kind === "deposit" ? "deposit" : t.kind === "publicWithdrawal" ? "withdrawn" : t.direction === "inbound" ? "received" : "sent";
    const fee = kind === "sent" && mine?.fee ? BigInt(mine.fee) : 0n, amount = BigInt(t.amount);
    // a send row is what left the wallet: the amount plus the seal.army fee paid in the same transaction
    return { sig, slot: BigInt(t.id.slot), kind, mint: String(t.asset), amount: fee && amount > fee ? amount - fee : amount, fee: fee && amount > fee ? fee : 0n, decimals: m.decimals, symbol: m.symbol || String(t.asset).slice(0, 4) + "…", to: mine?.to || "" } as HistRow;
  }).sort((a, b) => (a.slot === b.slot ? 0 : a.slot > b.slot ? -1 : 1));
}
// the time of a slot: one getBlockTime per slot, remembered on this device (a block's time never changes)
const TIMES = "slotTimes";
export async function slotTimes(slots: bigint[]): Promise<Record<string, number>> {
  let have: Record<string, number> = {}; try { have = (await chrome.storage.local.get(TIMES))[TIMES] || {} } catch {}
  const need = [...new Set(slots.map(String))].filter(s => !have[s]);
  for (const s of need) { try { const t = await conn.getBlockTime(Number(s)); if (t) have[s] = t } catch {} }
  if (need.length) { const keys = Object.keys(have); if (keys.length > 5000) for (const k of keys.slice(0, keys.length - 5000)) delete have[k]; try { await chrome.storage.local.set({ [TIMES]: have }) } catch {} }
  return have;
}

// ---- NFTs (public): list through the DAS API on seal.army, transfer / burn standard SPL NFTs ----
export type Nft = { id: string; name: string; image: string; collection: string; kind: string; supported: boolean; why?: string; account?: string; program?: string };
export async function publicNfts(): Promise<Nft[]> {
  const out: Nft[] = [];
  for (let page = 1; page <= 5; page++) {
    const r = await (await fetch(`${ORIGIN}/rpc`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getAssetsByOwner", params: { ownerAddress: owner, page, limit: 1000, displayOptions: { showFungible: false } } }) })).json();
    const items: any[] = r?.result?.items || [];
    for (const a of items) {
      if (a.interface === "FungibleToken" || a.interface === "FungibleAsset") continue;
      const im = a.content?.links?.image || a.content?.files?.[0]?.uri, col = a.grouping?.find((g: any) => g.group_key === "collection")?.collection_metadata?.name || "";
      const compressed = !!a.compression?.compressed, pnft = a.interface === "ProgrammableNFT", core = String(a.interface || "").startsWith("MplCore");
      out.push({ id: a.id, name: a.content?.metadata?.name || a.id.slice(0, 8), image: typeof im === "string" && /^https:\/\//.test(im) ? `${ORIGIN}/api/auction/img?u=${encodeURIComponent(im)}` : "", collection: col,
        kind: compressed ? "compressed NFT" : pnft ? "programmable NFT" : core ? "Core asset" : "NFT", supported: !compressed && !pnft && !core,
        ...(compressed || pnft || core ? { why: "transfer/burn for this NFT type comes in a later version" } : {}) });
    }
    if (items.length < 1000) break;
  }
  return out;
}
async function nftAccount(n: Nft) {
  const v = (await conn.getParsedTokenAccountsByOwner(new PublicKey(owner), { mint: new PublicKey(n.id) })).value.find((x: any) => x.account.data.parsed.info.tokenAmount.amount === "1");
  if (!v) throw new Error("token account not found for this NFT");
  return { account: v.pubkey, program: v.account.owner as PublicKey, decimals: v.account.data.parsed.info.tokenAmount.decimals as number };
}
async function sendLegacy(tx: Transaction, r: Review) {
  tx.feePayer = new PublicKey(owner); tx.recentBlockhash = (await conn.getLatestBlockhash()).blockhash;
  await review({ ...r, ...legacyParts(tx) });
  tx.addSignature(new PublicKey(owner), (globalThis as any).Buffer.from(await signOwner!(tx.serializeMessage())));
  const sig = await conn.sendRawTransaction(tx.serialize());
  for (let i = 0; i < 60; i++) { const st = (await conn.getSignatureStatuses([sig])).value[0]; if (st?.err) throw new Error("transaction failed"); if (st?.confirmationStatus === "confirmed" || st?.confirmationStatus === "finalized") return sig; await new Promise(x => setTimeout(x, 1000)) }
  throw new Error("not confirmed after 60 s: " + sig);
}
export async function transferNft(n: Nft, to: string) {
  if (!n.supported) throw new Error(n.why || "not supported");
  let dest: PublicKey; try { dest = new PublicKey(to) } catch { throw new Error("not a valid Solana address") }
  const me = new PublicKey(owner), mint = new PublicKey(n.id), a = await nftAccount(n), destAta = ataOf(dest, mint, a.program);
  const tx = new Transaction();
  tx.add({ programId: ATA_PROGRAM, keys: [{ pubkey: me, isSigner: true, isWritable: true }, { pubkey: destAta, isSigner: false, isWritable: true }, { pubkey: dest, isSigner: false, isWritable: false }, { pubkey: mint, isSigner: false, isWritable: false }, { pubkey: SystemProgram.programId, isSigner: false, isWritable: false }, { pubkey: a.program, isSigner: false, isWritable: false }], data: (globalThis as any).Buffer.from([1]) } as any);
  tx.add({ programId: a.program, keys: [{ pubkey: a.account, isSigner: false, isWritable: true }, { pubkey: mint, isSigner: false, isWritable: false }, { pubkey: destAta, isSigner: false, isWritable: true }, { pubkey: me, isSigner: true, isWritable: false }], data: (globalThis as any).Buffer.from([12, ...u64le(1n), a.decimals]) } as any);
  tx.add({ programId: a.program, keys: [{ pubkey: a.account, isSigner: false, isWritable: true }, { pubkey: me, isSigner: false, isWritable: true }, { pubkey: me, isSigner: true, isWritable: false }], data: (globalThis as any).Buffer.from([9]) } as any);   // close your now-empty account: rent back to you
  return sendLegacy(tx, { title: "transfer an NFT", lines: [["NFT", `${n.name} (${n.id})`], ["to", to], ["also", "closes your empty token account and returns its rent (~0.002 SOL) to you"], ["network fee", "~0.000005 SOL + ~0.002 SOL rent if the receiver has no account for it"]] });
}
export async function burnNft(n: Nft) {
  if (!n.supported) throw new Error(n.why || "not supported");
  const me = new PublicKey(owner), mint = new PublicKey(n.id), a = await nftAccount(n), tx = new Transaction();
  tx.add({ programId: a.program, keys: [{ pubkey: a.account, isSigner: false, isWritable: true }, { pubkey: mint, isSigner: false, isWritable: true }, { pubkey: me, isSigner: true, isWritable: false }], data: (globalThis as any).Buffer.from([15, ...u64le(1n), a.decimals]) } as any);
  tx.add({ programId: a.program, keys: [{ pubkey: a.account, isSigner: false, isWritable: true }, { pubkey: me, isSigner: false, isWritable: true }, { pubkey: me, isSigner: true, isWritable: false }], data: (globalThis as any).Buffer.from([9]) } as any);
  return sendLegacy(tx, { title: "BURN an NFT (permanent)", lines: [["NFT", `${n.name} (${n.id})`], ["⚠ permanent", "the NFT is destroyed forever: nobody can recover it"], ["you get back", "the token account rent (~0.002 SOL)"]] });
}

// ---- recover SOL: close empty token accounts (their rent goes back to you) ----
export type EmptyAcc = { account: string; mint: string; program: string; lamports: number; symbol: string };
export async function emptyTokenAccounts(): Promise<EmptyAcc[]> {
  const all: EmptyAcc[] = [];
  for (const prog of TOKEN_PROGRAMS) for (const x of (await conn.getParsedTokenAccountsByOwner(new PublicKey(owner), { programId: new PublicKey(prog) })).value) {
    const i = (x.account.data as any).parsed.info;
    if (i.tokenAmount.amount !== "0" || i.state === "frozen") continue;
    if ((i.extensions || []).some((e: any) => e.extension === "transferFeeAmount" && Number(e.state?.withheldAmount) > 0)) continue;   // withheld fees block closing
    all.push({ account: x.pubkey.toBase58(), mint: i.mint, program: prog, lamports: x.account.lamports, symbol: "" });
  }
  await metaOf(all.map(a => a.mint)); all.forEach(a => (a.symbol = meta.get(a.mint)?.symbol || ""));
  return all;
}
export async function closeAccounts(list: EmptyAcc[], note: (s: string) => void) {
  const me = new PublicKey(owner); let got = 0, n = 0;
  for (let k = 0; k < list.length; k += 12) {
    const part = list.slice(k, k + 12), tx = new Transaction();
    for (const a of part) tx.add({ programId: new PublicKey(a.program), keys: [{ pubkey: new PublicKey(a.account), isSigner: false, isWritable: true }, { pubkey: me, isSigner: false, isWritable: true }, { pubkey: me, isSigner: true, isWritable: false }], data: (globalThis as any).Buffer.from([9]) } as any);
    const sum = part.reduce((x, a) => x + a.lamports, 0);
    note(`closing ${part.length} account(s)…`);
    await sendLegacy(tx, { title: "recover SOL: close empty token accounts", lines: [["accounts", `${part.length}: ${part.map(a => a.symbol || a.mint.slice(0, 6)).join(", ")}`], ["you get back", `${sol(sum)} SOL (their rent)`], ["note", "only empty accounts; you can receive these tokens again later (a new account is created then)"]] });
    got += sum; n += part.length;
  }
  return { got, n };
}

// Ring Portal (seal.army/portal): pay an order's exact amount privately to portal.ring. No seal.army send fee (the portal's
// price already includes its costs), gas by the relayer. SOL only here; USDC orders are paid on seal.army/portal.
export async function payPortal(codeHex: string, amount: bigint, note: (s: string) => void) {
  const to = ShieldedAddress.fromBytes(unhex(codeHex));
  const w = await privateWallet(), picked = await pick(w, amount), me = kp!.toSolanaSigner();
  if (picked.length > 4) throw new Error("your private SOL is split in many small notes: combine them first (private tab), then pay");
  note("proving the private payment to portal.ring…");
  return privateTx(async fp => {
    const t = new ConfidentialTransfer(kp!.shieldedAddress(), picked.map(u => ProofInputUtxo.fromKeypair(u, kp!)), fp);
    t.send(to, SOL_MINT, amount);
    const data = await client!.proveTransact(t.sign(kp!, assets), LocalKeys.fromKeypair(kp!, client!.proofService));
    return [await transactInstruction({ payer: payerSigner(fp), ownerSigners: [me], inputTree: client!.tree, outputTree: client!.tree, data })];
  }, note, { title: "Ring Portal payment", lines: [["to", "portal.ring"], ["amount", `${sol(amount)} SOL (exact, matches your order)`], ["seal.army fee", "none here: included in the portal quote"], ["visible on chain", "only that a ring transaction happened"]] });
}
