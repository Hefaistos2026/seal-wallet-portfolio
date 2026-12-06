// Ops (seal.army): swap any token from a private balance. The wallet side of it, independent of the extension UI:
// Ops note keys, the Ops balance (notes read from the indexer and decrypted here), quotes, and the buy / sell / leave
// flows. Proofs are made here (our circuits in WebAssembly + the Helius prover for the private transaction); the
// relayer only ever receives proofs.
import { SOL_MINT, ShieldedAddress, ShieldedKeypair, SigningKey, NullifierKey, ViewingKey, createSprClient, initializePoseidon, syncWallet, type Bytes32 } from "@heliuslabs/spr-next";
import { atSlot } from "@heliuslabs/spr-next/client";
import { encodeTransactInstructionData } from "@heliuslabs/spr-next/interface";
import { randomBlinding } from "@heliuslabs/spr-next/keypair";
import { ShieldedPda, bindProgramTransaction, toProgramWalletUtxo } from "@heliuslabs/spr-next/program";
import { AssetRegistry, LocalShieldedKeys, Wallet, decryptTransactions } from "@heliuslabs/spr-next/transaction";
import { address, getAddressEncoder, getBase58Decoder, getProgramDerivedAddress, type Address } from "@solana/kit";

export const POOL_PROGRAM = address("FKjPCXe5Ris92y92Ehe77cgQwihFm3yuqfw2cv5EmT3G");
const RINGS_PROGRAM = address("ring1GaLCuJnkUMVkX2JeZLTTX17wKsV4fZmPVzXANW");
const MAX_NOTES = 2;            // the circuits spend at most 2 notes at once
const SCAN_GAP = 12;            // note indexes looked at past the last one used (recovery on a new device)
export const BUY_RESERVE = 3_000_000n; // "max" buys leave this much SOL as change (launchpad account rent; returned if unused)

export type Circuit = "run" | "leave" | "leave_public";
export interface OpsDeps {
  spr: { solanaRpcUrl: string; indexerUrl: string; proverUrl: string; proofDataSource: "client" | "prover"; proverTee?: unknown; treeId?: number };
  relayer: string;                                                   // base URL of the relayer API (…/v1 or …/api/ops)
  wasm: any;                                                         // the seal_ops_pool wasm module, initialized
  artifact: (c: Circuit, file: string) => Promise<Uint8Array>;      // circuit.xbc, pk.bin, vk.bin, sources.json
  storage: { get(k: string): Promise<any>; set(k: string, v: any): Promise<void> };
}
export interface OpsNote { index: number; mint: string; amount: bigint; utxo: any }
export interface Quote { [k: string]: any }

// The relayer is trusted to run the trade, not with the money: what this wallet proves must be exactly what the
// user was shown, and the relayer's fee can't be more than a transaction really costs. With an honest relayer these
// never fail; a compromised one can then only refuse service.
const MAX_SLIPPAGE_BPS = 1_500n;            // the relayer's own ceiling (auto and custom)
const MAX_NET_FEE = 200_000n;               // gas per trade incl. a prepaid private move (real: 25k–50k lamports)
const MAX_FIRST_TRADE = 30_000_000n;        // one-time rent for a new token (registry, Rings account, token accounts)
function checkQuote(q: Quote, side: "buy" | "sell", amount: bigint) {
  const pi = q.proof_inputs || {}, bad = (why: string) => { throw new Error(`the relayer's quote looks wrong (${why}): nothing was sent`) };
  for (const k of ["amount_in", "min_out", "relayer_fee"]) if (String(pi[k]) !== String(q[k])) bad(`${k} shown ≠ ${k} proved`);
  if (BigInt(pi.amount_in) > amount) bad("spends more than you asked");
  if (q.side !== side) bad("wrong side");
  const out = BigInt(q.out_amount), min = BigInt(q.min_out), slip = BigInt(q.slippage_bps ?? MAX_SLIPPAGE_BPS);
  if (slip > MAX_SLIPPAGE_BPS || min * 10_000n < out * (10_000n - slip) - 10_000n) bad("minimum below the slippage");
  const first = BigInt(q.first_trade_fee || 0), fee = BigInt(q.relayer_fee);
  if (first > MAX_FIRST_TRADE || fee < first || fee - first > MAX_NET_FEE) bad("relayer fee too high");
  const exp = Number(pi.expiry), now = Date.now() / 1000;
  if (!(exp > now - 30 && exp < now + 600)) bad("expiry");
}

const enc = getAddressEncoder();
const hex = (b: Uint8Array) => [...b].map(x => x.toString(16).padStart(2, "0")).join("");
const field = (h: string) => BigInt("0x" + h).toString();
const sha = async (...parts: (Uint8Array | string)[]) => {
  const bytes = parts.map(p => typeof p === "string" ? new TextEncoder().encode(p) : p);
  const all = new Uint8Array(bytes.reduce((n, b) => n + b.length, 0)); let o = 0; for (const b of bytes) { all.set(b, o); o += b.length }
  return new Uint8Array(await crypto.subtle.digest("SHA-256", all));
};
const sum = (ns: OpsNote[]) => ns.reduce((s, n) => s + n.amount, 0n);
const u32 = (i: number) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, i, true); return b };

export class Ops {
  #deps: OpsDeps; #client: any = null; #master: Uint8Array | null = null; #ring: ShieldedKeypair | null = null; #owner = "";
  #pool: Address | null = null; #assets = new AssetRegistry();
  /** the slot of our last transaction: reads wait until the indexer has it */
  #slot = 0n;
  constructor(deps: OpsDeps) { this.#deps = deps }

  /** `ringSeed` = the 32-byte seed of the user's private (Rings) wallet; Ops keys derive from it, nothing is stored. */
  async open(ringSeed: Uint8Array, owner: string) {
    await initializePoseidon();
    this.#client ??= await createSprClient(this.#deps.spr as any);
    [this.#pool] = await getProgramDerivedAddress({ programAddress: POOL_PROGRAM, seeds: ["ops_pool"] });
    this.#master = await sha("seal.army/ops/derive/v1", ringSeed);
    this.#ring = ShieldedKeypair.fromKeypair(SigningKey.fromEd25519Bytes(ringSeed.slice() as Bytes32));
    this.#owner = owner;
    for (const m of await this.#knownMints()) await this.#learnMint(m).catch(() => {});
  }
  /** the private (Rings) SOL balance of this wallet */
  async privateSol(): Promise<bigint> {
    const kp = this.#ring!, w = new Wallet({ identity: kp.shieldedAddress(), registry: this.#assets });
    await syncWallet({ wallet: w, keys: LocalShieldedKeys.fromKeypair(kp), client: this.#client, config: { pageLimit: 50 } } as any);
    return w.utxos().filter((u: any) => !u.spent && u.utxo.asset === SOL_MINT).reduce((s: bigint, u: any) => s + BigInt(u.utxo.amount), 0n);
  }
  /** the private wallet's address (hex), as the seal.army deposit memo names it */
  privateAddressHex() { return hex(this.#ring!.shieldedAddress().toBytes()) }
  close() { this.#master?.fill(0); this.#master = null; this.#ring = null; this.#owner = "" }
  get isOpen() { return !!this.#master }

  // ---- keys: note i owns a one-time nullifier key and viewing key, so no two Ops notes can be linked ----
  async #noteKeys(i: number): Promise<ShieldedPda> {
    const nk = (await sha("seal.army ops nk", this.#master!, u32(i))).slice(0, 31);
    const vk = await sha("seal.army ops vk", this.#master!, u32(i));
    return ShieldedPda.withViewingKey(this.#pool!, NullifierKey.fromSecret(nk as any), ViewingKey.fromBytes(vk as Bytes32));
  }
  async #ownerHash(i: number) { const p = await this.#noteKeys(i); try { return hex(p.shieldedAddress().ownerHash()) } finally { p.destroy() } }
  #key = (k: string) => `ops.${k}.${this.#owner}`;
  async #next(): Promise<number> { return Number(await this.#deps.storage.get(this.#key("next")) || 0) }
  /** reserves `n` fresh note indexes before anything is sent, so a crash never reuses one */
  async #take(n: number) { const i = await this.#next(); await this.#deps.storage.set(this.#key("next"), i + n); return i }
  async #knownMints(): Promise<string[]> { return (await this.#deps.storage.get(this.#key("mints"))) || [] }
  async #learnMint(mint: string) {
    const reg = await this.#client.solanaRpc.getAccountInfo(await this.#registryPda(mint), { encoding: "base64" }).send();
    if (!reg.value) return false;
    const data = Uint8Array.from(atob(reg.value.data[0]), c => c.charCodeAt(0));
    const id = new DataView(data.buffer).getBigUint64(40, true); // SplAssetRegistry: disc 1 + reserved 7 + mint 32 + asset_id u64
    try { this.#assets.insert(id, address(mint)) } catch { /* already known */ }
    const known = await this.#knownMints(); if (!known.includes(mint)) await this.#deps.storage.set(this.#key("mints"), [...known, mint]);
    return true;
  }
  async #registryPda(mint: string) {
    const [p] = await getProgramDerivedAddress({ programAddress: RINGS_PROGRAM, seeds: ["spl_asset_registry", enc.encode(address(mint))] });
    return p;
  }

  // ---- the Ops balance ----
  /** every unspent Ops note of this wallet, per token (SOL = "SOL") */
  async notes(): Promise<OpsNote[]> {
    const tag = enc.encode(this.#pool!) as Uint8Array;
    const txs: any[] = []; let token: any = undefined;
    for (let page = 0; page < 40; page++) {
      const r = await this.#client.getShieldedTransactionsByTags({ tags: [tag], limit: 100, ...(token ? { paginationToken: token } : {}) }, this.#slot ? atSlot(this.#slot) : undefined);
      txs.push(...r.data.flatMap((i: any) => i.events)); token = r.paginationToken; if (!token) break;
    }
    const found: OpsNote[] = []; let last = -1;
    const end = Math.max(await this.#next(), 0) + SCAN_GAP;
    for (let i = 0; i < end; i++) {
      const id = await this.#noteKeys(i);
      try {
        const addr = id.shieldedAddress();
        const wallet = new Wallet({ identity: addr, registry: this.#assets });
        const keys = LocalShieldedKeys.fromKeys({ address: addr, viewingKeys: [id.viewingKey()], nullifierKey: id.nullifierKey() });
        try { await decryptTransactions({ wallet, keys, transactions: txs }) } finally { keys.destroy() }
        for (const u of wallet.utxos()) {
          if (u.spent || BigInt(u.utxo.amount) === 0n) continue;
          found.push({ index: i, mint: u.utxo.asset === SOL_MINT ? "SOL" : String(u.utxo.asset), amount: BigInt(u.utxo.amount), utxo: toProgramWalletUtxo(u, { nullifierPublicKey: id.nullifierPublicKey(), treeId: this.#client.treeId, assets: this.#assets }) });
          last = Math.max(last, i);
        }
      } finally { id.destroy() }
    }
    if (last + 1 > await this.#next()) await this.#deps.storage.set(this.#key("next"), last + 1);
    // spent ones: their nullifier shows up on chain (the spend itself carries no Ops output, so ask by nullifier)
    if (!found.length) return found;
    const spent = new Set<string>();
    const r = await this.#client.getShieldedTransactionsByNullifiers({ nullifiers: found.map(n => n.utxo.nullifier), limit: 100 }, this.#slot ? atSlot(this.#slot) : undefined);
    for (const t of r.data.flatMap((i: any) => i.events)) for (const n of t.nullifiers || []) spent.add(hex(n));
    return found.filter(n => !spent.has(hex(n.utxo.nullifier)));
  }
  static totals(notes: OpsNote[]) { const t = new Map<string, bigint>(); for (const n of notes) t.set(n.mint, (t.get(n.mint) || 0n) + n.amount); return t }

  #seen(r: any) { if (r?.slot && BigInt(r.slot) > this.#slot) this.#slot = BigInt(r.slot) }

  // ---- relayer ----
  async #api(path: string, body?: any) {
    const r = await fetch(this.#deps.relayer + path, body === undefined ? {} : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({ error: `relayer answered ${r.status}` }));
    if (!r.ok) throw Object.assign(new Error(j.error || "refused"), { requote: !!j.requote });
    return j;
  }
  info() { return this.#api("/info") }
  /** side buy: amount = lamports of SOL to spend; sell: token units. slippage = "auto" or bps */
  quote(side: "buy" | "sell", mint: string, amount: bigint, slippage: "auto" | number = "auto", prepayLeave = false): Promise<Quote> {
    return this.#api("/quote", { side, mint, amount_in: amount.toString(), slippage_bps: slippage, prepay_leave: prepayLeave });
  }

  // ---- proofs ----
  async #prove(c: Circuit, build: (inputs: any, sender: Uint8Array, payer: string) => unknown, inputs: any, sender: Uint8Array, payer: string) {
    const w = this.#deps.wasm;
    const tx = await bindProgramTransaction(build as any, { assets: this.#assets })(inputs, sender, payer);
    const [xbc, pk, vkb, src] = await Promise.all(["circuit.xbc", "pk.bin", "vk.bin", "sources.json"].map(f => this.#deps.artifact(c, f)));
    const session = new w.ProvingSession(xbc, pk, new TextDecoder().decode(src)), vk = new w.VerifyingKey(vkb);
    try {
      const bundle = session.prove(tx.proofInputs, {});
      try {
        if (!vk.verify(bundle.proof, bundle.publicInputs)) throw new Error("the Ops proof does not verify: nothing was sent");
        const { compressedProof: p } = w.programProof(bundle.proof, bundle.publicInputs, tx.publicHash);
        return { tx, proof: hex(p.a) + hex(p.b) + hex(p.c) };
      } finally { bundle.free() }
    } finally { session.free(); vk.free() }
  }

  /**
   * Buy (SOL → token) or sell (token → SOL), from Ops notes, or for a buy straight from the private (Rings) SOL balance.
   * `confirm` sees the quote before anything is proved or sent and can cancel. Returns the signature.
   */
  /** `autoPrivate` (buys): the SOL change moves to the private balance right after, its fee pre-paid in the buy */
  async swap(o: { side: "buy" | "sell"; mint: string; amount: bigint; slippage?: "auto" | number; from: "ops" | "private"; confirm: (q: Quote) => Promise<boolean>; note?: (s: string) => void; autoPrivate?: boolean }) {
    const note = o.note || (() => {});
    if (o.side === "buy" && o.from === "ops") {
      // one trade spends the notes of one Ops key (at most 2), and every trade leaves its change under a new key, so Ops SOL
      // ends up split. When no single key covers the buy, move all Ops SOL to the private balance (private, free) and buy from there
      const byKey = new Map<number, OpsNote[]>();
      for (const n of await this.notes()) if (n.mint === "SOL") byKey.set(n.index, [...(byKey.get(n.index) || []), n]);
      const groups = [...byKey.values()].map(g => g.sort((a, b) => (b.amount > a.amount ? 1 : -1)).slice(0, MAX_NOTES));
      const est = o.amount + o.amount / 1000n + 10_000_000n; // the 0.1% fee, network fees and a possible first-trade setup
      if (!groups.some(g => sum(g) >= est)) {
        const total = groups.reduce((s, g) => s + sum(g), 0n), before = await this.privateSol();
        if (total + before < est) throw new Error(`not enough SOL for this trade: Ops ${Number(total) / 1e9} + private ${Number(before) / 1e9} SOL, it needs about ${Number(est) / 1e9} SOL`);
        for (let i = 0; i < groups.length; i++) { note(`your Ops SOL is split over several notes: moving it to your private balance first (${i + 1}/${groups.length}, private, free)…`); await this.toPrivate(groups[i], note) }
        note("waiting for the moved SOL to show in your private balance…");
        for (let i = 0; i < 20 && (await this.privateSol()) < before + total; i++) await new Promise(r => setTimeout(r, 3000));
        return this.swap({ ...o, from: "private" });
      }
    }
    let approved: Quote | null = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      note(attempt ? "the price moved: getting a fresh quote…" : "getting a quote…");
      const q = await this.quote(o.side, o.mint, o.amount, o.slippage ?? "auto", o.side === "buy" && !!o.autoPrivate);
      checkQuote(q, o.side, o.amount);
      if (attempt === 0 && !(await o.confirm(q))) throw new Error("cancelled");
      // a fresh quote after a price move goes through silently only when it is no worse than what the user approved
      // (fee not higher, minimum at most 3% lower); anything worse is shown to the user again
      if (attempt === 1 && (BigInt(q.relayer_fee) > BigInt(approved!.relayer_fee) || BigInt(q.min_out) * 100n < BigInt(approved!.min_out) * 97n) && !(await o.confirm(q))) throw new Error("cancelled");
      approved = attempt === 0 ? q : approved;
      try {
        const r = await this.#swapOnce(o, q, note);
        if (o.side === "buy" && o.autoPrivate) {
          // the change note is the second index #swapOnce reserved
          const change = (await this.notes()).filter(n => n.mint === "SOL" && n.index === r.changeIndex);
          if (change.length) { note("moving the SOL change to your private balance…"); await this.toPrivate(change, note).catch(e => note(`the change stays in Ops (${e?.message || e}): move it with "→ private balance"`)) }
        }
        return r.signature;
      }
      catch (e: any) { if (!e?.requote || attempt) throw e }
    }
    throw new Error("unreachable");
  }

  async #swapOnce(o: { side: "buy" | "sell"; mint: string; from: "ops" | "private" }, q: Quote, note: (s: string) => void) {
    const pi = q.proof_inputs, info = await this.info();
    const need = BigInt(pi.amount_in) + (o.side === "buy" ? BigInt(q.protocol_fee) + BigInt(pi.relayer_fee) : 0n);
    // the notes to spend: largest first, at most 2
    let notes: any[], sender: any, signer: SigningKey | null = null, keysFor: any;
    if (o.from === "private") {
      if (o.side !== "buy") throw new Error("sells spend Ops notes");
      const kp = this.#ring!, addr = kp.shieldedAddress();
      const w = new Wallet({ identity: addr, registry: this.#assets });
      await syncWallet({ wallet: w, keys: LocalShieldedKeys.fromKeypair(kp), client: this.#client, config: { pageLimit: 50 } } as any);
      const all = w.utxos().filter((u: any) => !u.spent && u.utxo.asset === SOL_MINT).sort((a: any, b: any) => (BigInt(b.utxo.amount) > BigInt(a.utxo.amount) ? 1 : -1)).slice(0, MAX_NOTES);
      if (all.reduce((s: bigint, u: any) => s + BigInt(u.utxo.amount), 0n) < need) {
        // the private SOL is spread over many small notes: the caller combines them (one private self-transfer), then retries
        throw Object.assign(new Error("your private SOL is spread over many small notes: they need to be combined first"), { code: "OPS_CONSOLIDATE", need: need + 3_000_000n });
      }
      notes = all.map((u: any) => toProgramWalletUtxo(u, { nullifierPublicKey: kp.nullifierPublicKey(), treeId: this.#client.treeId, assets: this.#assets }));
      sender = kp; keysFor = kp; signer = (kp as any);
    } else {
      // every Ops note has its own key, and one run spends the notes of one key: pick the key holding the most
      const byKey = new Map<number, OpsNote[]>();
      for (const n of await this.notes()) if (n.mint === (o.side === "buy" ? "SOL" : o.mint)) byKey.set(n.index, [...(byKey.get(n.index) || []), n]);
      const best = [...byKey.values()].map(g => g.sort((a, b) => (b.amount > a.amount ? 1 : -1)).slice(0, MAX_NOTES)).sort((a, b) => (sum(b) > sum(a) ? 1 : -1))[0] || [];
      if (sum(best) < need) throw new Error(`not enough in one Ops note for this trade (needs ${need}, the largest has ${sum(best)})`);
      notes = best.map(n => n.utxo); sender = await this.#noteKeys(best[0].index); keysFor = sender;
    }
    const outI = await this.#take(2);
    note("making the proofs (on this device)…");
    const { tx, proof } = await this.#prove("run", this.#deps.wasm.runTransaction, {
      private: { txContext: { blindingSeed: randomBlinding(), outputTreeId: pi.tree_id }, notes, stage: [...enc.encode(address(pi.stage))] },
      public: {
        amountIn: BigInt(pi.amount_in), minOut: BigInt(pi.min_out), relayerFee: BigInt(pi.relayer_fee), expiry: BigInt(pi.expiry),
        callHash: field(pi.call_hash), outOwner: field(await this.#ownerHash(outI)), changeOwner: field(await this.#ownerHash(outI + 1)), relayer: field(pi.relayer),
      },
    }, sender.shieldedAddress().toBytes(), info.relayer);
    const transact = await this.#client.proveTransact(tx.transaction.encryptWithKeys(keysFor), [keysFor]);
    if (o.side === "buy") await this.#learnMint(o.mint).catch(() => {});
    note("sending through the seal.army relayer…");
    const body: any = { quote_id: q.quote_id, proof, transact: hex(encodeTransactInstructionData(transact)), out_owner: await this.#ownerHash(outI), change_owner: await this.#ownerHash(outI + 1) };
    if (o.from === "private") body.owner_signer = this.#ring!.toSolanaSigner().address;
    let r = await this.#api("/build", body);
    if (r.build_id) {
      // swapping straight from private SOL: the private wallet signs the transaction as the owner of those notes
      const msg = Uint8Array.from(atob(r.message), c => c.charCodeAt(0));
      const sig = await (signer as any).sign(msg);
      r = await this.#api("/send", { build_id: r.build_id, signature: getBase58Decoder().decode(sig) });
    }
    if (o.side === "buy") await this.#learnMint(o.mint).catch(() => {});
    if (o.from === "ops") sender.destroy();
    this.#seen(r);
    return { signature: r.signature as string, changeIndex: outI + 1 };
  }

  /** an Ops note (SOL or token) back to the private (Rings) balance: fully private, the relayer pays the gas */
  async toPrivate(n: OpsNote[], note: (s: string) => void = () => {}) {
    if (!n.length || n.length > MAX_NOTES || new Set(n.map(x => x.index)).size !== 1 || new Set(n.map(x => x.mint)).size !== 1) throw new Error("pick up to 2 notes of one Ops key and one token");
    const info = await this.info(), sender = await this.#noteKeys(n[0].index), dest: ShieldedAddress = this.#ring!.shieldedAddress();
    try {
      note("making the proofs (on this device)…");
      const { tx, proof } = await this.#prove("leave", this.#deps.wasm.leaveTransaction, {
        private: { txContext: { blindingSeed: randomBlinding(), outputTreeId: this.#client.treeId }, notes: n.map(x => x.utxo) },
        public: { destination: dest.toBytes() },
      }, sender.shieldedAddress().toBytes(), info.relayer);
      const transact = await this.#client.proveTransact(tx.transaction.encryptWithKeys(sender), [sender]);
      note("sending…");
      const r = await this.#api("/leave", { proof, transact: hex(encodeTransactInstructionData(transact)), destination_owner_hash: hex(dest.ownerHash()), destination_viewing_pubkey: hex(dest.viewingPublicKey.toBytes()) });
      this.#seen(r);
      return r.signature as string;
    } finally { sender.destroy() }
  }

  /** Ops SOL notes to a public address (visible on chain: the amount and that address); the relayer fee comes off it */
  async toPublic(n: OpsNote[], destination: string, note: (s: string) => void = () => {}) {
    if (!n.length || n.length > MAX_NOTES || new Set(n.map(x => x.index)).size !== 1 || n.some(x => x.mint !== "SOL")) throw new Error("pick up to 2 SOL notes of one Ops key");
    const info = await this.info(), fee = BigInt(info.relayer_fee);
    if (fee > MAX_NET_FEE) throw new Error("the relayer's fee looks wrong: nothing was sent");
    const sender = await this.#noteKeys(n[0].index);
    try {
      note("making the proofs (on this device)…");
      const { tx, proof } = await this.#prove("leave_public", this.#deps.wasm.leavePublicTransaction, {
        private: { txContext: { blindingSeed: randomBlinding(), outputTreeId: this.#client.treeId }, notes: n.map(x => x.utxo), destination: [...enc.encode(address(destination))], relayer: [...enc.encode(address(info.relayer))] },
        public: { relayerFee: fee },
      }, sender.shieldedAddress().toBytes(), info.relayer);
      const transact = await this.#client.proveTransact(tx.transaction.encryptWithKeys(sender), [sender]);
      note("sending…");
      const r = await this.#api("/leave_public", { proof, transact: hex(encodeTransactInstructionData(transact)), relayer_fee: fee.toString(), destination });
      this.#seen(r);
      return r.signature as string;
    } finally { sender.destroy() }
  }
}
