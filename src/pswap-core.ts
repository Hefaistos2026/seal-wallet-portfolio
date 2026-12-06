// Private Swap (seal.army): SOL <-> USDC, SOL <-> ARMY, … (one pool and one maker per token) with the seal.army maker, inside the Helius Privacy Rings. Shared by the Ops
// Terminal and Seal Wallet (UI-free). A swap is ONE private transfer co-signed by this wallet and the maker: the maker
// hands over a quote note and only its nullifier secret (never its spending key); this device builds + proves the
// transfer (the user's note + the maker's note → USDC/SOL to the user, the payment + the note's remainder to the
// maker) and signs; the maker checks its outputs and signs last. On chain: a normal ring transfer, no swap.
// The maker's fee wallet pays the network fee (it is in the quote): the user needs no public SOL.
import { NullifierKey, SOL_MINT, ShieldedAddress, ShieldedKeypair, ShieldedPublicKey, SigningKey, createSprClient, initializePoseidon, syncWallet, type Bytes32 } from "@heliuslabs/spr-next";
import { SignedTeePolicy } from "@heliuslabs/spr-next/client";
import { transactInstruction } from "@heliuslabs/spr-next/interface";
import { AssetRegistry, ConfidentialTransfer, LocalShieldedKeys, Mint, ProofInputUtxo, Utxo, Wallet } from "@heliuslabs/spr-next/transaction";
import { address, appendTransactionMessageInstructions, createNoopSigner, createTransactionMessage, getAddressEncoder, getBase64EncodedWireTransaction, getProgramDerivedAddress,
  partiallySignTransactionMessageWithSigners, pipe, setTransactionMessageConfig, setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash } from "@solana/kit";

export const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
/** every token is its own pool with its own maker (never sharing SOL); the list comes from the server (loadPools), so a new
 *  pool needs no app release. id "" = the original SOL/USDC route. */
export type Pool = { id: string; symbol: string; mint: string; decimals: number; digits: number };
const TOKENS = new Map<string, Pool>([[USDC, { id: "", symbol: "USDC", mint: USDC, decimals: 6, digits: 2 }]]);
export async function loadPools(origin: string): Promise<Pool[]> {
  const ok = (p: any) => p && /^[a-z0-9-]{1,24}$/.test(p.id) && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(p.mint) && /^[A-Za-z0-9$.]{1,12}$/.test(p.symbol)
    && Number.isInteger(p.decimals) && p.decimals >= 0 && p.decimals <= 12 && p.mint !== SOL_MINT;
  let list: Pool[] = [];
  try {
    const j = await (await fetch(`${origin}/api/rfq/pools`)).json();
    list = (j?.pools || []).filter(ok).map((p: any) => ({ id: p.id, symbol: p.symbol, mint: p.mint, decimals: p.decimals, digits: Number.isInteger(p.digits) ? Math.min(6, Math.max(0, p.digits)) : 2 }));
  } catch {}
  if (!list.length) list = [TOKENS.get(USDC)!];                            // older server: SOL/USDC only
  for (const p of list) TOKENS.set(p.mint, p);
  return list;
}
export { SOL_MINT };
const RINGS = address("ring1GaLCuJnkUMVkX2JeZLTTX17wKsV4fZmPVzXANW");
const hex = (b: Uint8Array) => [...b].map(x => x.toString(16).padStart(2, "0")).join("");
const unhex = (s: string) => Uint8Array.from(s.match(/../g)!.map(h => parseInt(h, 16)));
export const decimals = (a: string) => (a === SOL_MINT ? 9 : TOKENS.get(a)?.decimals ?? 6);
export const assetName = (a: string) => (a === SOL_MINT ? "SOL" : TOKENS.get(a)?.symbol ?? "token");
export const digits = (a: string) => (a === SOL_MINT ? 6 : TOKENS.get(a)?.digits ?? 2);
export const fmt = (a: string, v: bigint | string) => (Number(v) / 10 ** decimals(a)).toLocaleString("en", { maximumFractionDigits: digits(a) });

// The SDK's ConfidentialTransfer accepts only the owner's own notes; a co-signed swap also spends the maker's note.
// The bundles that include this file (web-term/build.mjs, build.sh) let exactly the inputs in this set through that
// one owner check, for one constructor call; nothing else changes.
const FOREIGN = new WeakSet<object>(); (globalThis as any).__sealRfqInputs = FOREIGN;

export type Quote = { id: string; side: "buy" | "sell"; expiresAt: number; makerAsset: string; makerOut: string; takerAsset: string; takerIn: string; remainder: string;
  note: { owner: string; asset: string; amount: string; blinding: string }; nullifierSecret: string; oneTime: string; payer: string; maker: string; treeId: number;
  usd: number; price: number; spreadBps: number; networkFee: string };
export type Balances = { sol: bigint; usdc: bigint; amounts: Record<string, bigint>; utxos: any[] };
/** the private balance of `asset` (SOL or any pool token) */
export const held = (b: Balances, a: string) => (a === SOL_MINT ? b.sol : b.amounts[a] ?? 0n);
/** a swap built, proved and signed by this device and simulated, waiting for the user's OK */
export type Prepared = { q: Quote; tx: string; blindings: string[]; mine: string; youGet: bigint };
const noteId = (u: any) => `${String(u.asset)}:${String(u.amount)}:${hex(u.blinding)}`;
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const big = (v: unknown) => JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? String(x) : x));

export class PrivateSwap {
  #origin: string; #pool: string; #me: ShieldedKeypair | null = null; #client: any = null; #assets: AssetRegistry | null = null;
  #token: string;
  constructor(origin: string, pool?: Pool) { this.#origin = origin; this.#pool = pool?.id ?? ""; this.#token = pool?.mint ?? USDC }
  get isOpen() { return !!this.#me }
  /** the token this pool swaps against SOL */
  get token() { return this.#token }
  #api = async (path: string, body?: unknown) => {
    const r = await fetch(`${this.#origin}/api/rfq/${this.#pool ? this.#pool + "/" : ""}${path}`, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {});
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw Object.assign(new Error(j.error || `private swap: error ${r.status}`), { untouched: j.untouched === true }); return j;
  };
  /** `ringSeed` = the 32-byte seed of the user's private (Rings) wallet; a copy of the keypair is kept until close() */
  async open(ringSeed: Uint8Array) {
    await initializePoseidon();
    this.#me = ShieldedKeypair.fromKeypair(SigningKey.fromEd25519Bytes(ringSeed.slice() as Bytes32));
    this.#client ??= await createSprClient({ solanaRpcUrl: `${this.#origin}/rpc`, indexerUrl: `${this.#origin}/spr`, proverUrl: `${this.#origin}/spr`, proofDataSource: "prover", proverTee: SignedTeePolicy.forNetwork("mainnet") } as any);
    if (!this.#assets) {
      // the tokens' asset ids in the ring: SplAssetRegistry = disc 1 + reserved 7 + mint 32 + asset_id u64
      const a = new AssetRegistry();
      for (const mint of new Set([USDC, this.#token, ...TOKENS.keys()])) {
        const [reg] = await getProgramDerivedAddress({ programAddress: RINGS, seeds: ["spl_asset_registry", getAddressEncoder().encode(address(mint))] });
        const v = (await this.#client.solanaRpc.getAccountInfo(reg, { encoding: "base64" }).send()).value;
        if (!v) { if (mint === this.#token) throw new Error(`${assetName(mint)} is not registered in the ring`); continue }
        const d = Uint8Array.from(atob(v.data[0]), c => c.charCodeAt(0));
        a.insert(new DataView(d.buffer).getBigUint64(40, true), address(mint));
      }
      this.#assets = a;
    }
  }
  close() { this.#me = null }
  /** the pair: live price, spread, network fee, limits, largest available sizes, live / paused */
  async info() { return (await this.#api("info")).pairs[0] }
  async balances(): Promise<Balances> {
    const me = this.#me!, w = new Wallet({ identity: me.shieldedAddress(), registry: this.#assets! });
    await syncWallet({ wallet: w, keys: LocalShieldedKeys.fromKeypair(me), client: this.#client, config: { pageLimit: 50 } } as any);
    const utxos = w.utxos().filter((u: any) => !u.spent && BigInt(u.utxo.amount) > 0n);
    const sum = (a: string) => utxos.filter((u: any) => String(u.utxo.asset) === a).reduce((s: bigint, u: any) => s + BigInt(u.utxo.amount), 0n);
    const amounts: Record<string, bigint> = {}; for (const m of TOKENS.keys()) amounts[m] = sum(m);
    return { sol: sum(SOL_MINT), usdc: sum(USDC), amounts, utxos };
  }
  /** the largest single private note of `asset` (one swap spends one of your notes) */
  static largest(b: Balances, asset: string) { return b.utxos.filter((u: any) => String(u.utxo.asset) === asset).reduce((m: bigint, u: any) => (BigInt(u.utxo.amount) > m ? BigInt(u.utxo.amount) : m), 0n) }
  /** buy: pay `amount` SOL for the pool's token; sell: pay `amount` of the token for SOL */
  async quote(side: "buy" | "sell", amount: number): Promise<Quote> { return this.#api(`quote?side=${side}&amount=${amount}`) }
  /** builds + proves + signs the swap for quote `q` on this device, then simulates it (everything but the maker's signature
   *  is checked: notes unspent, proof valid, amounts): a swap that would fail is refused here, before the user confirms */
  async prepare(q: Quote, note: (t: string) => void = () => {}): Promise<Prepared> {
    const me = this.#me!, assets = this.#assets!, client = this.#client;
    if (Date.now() > q.expiresAt) throw new Error("quote expired: ask again");
    const b = await this.balances(), want = BigInt(q.takerIn);
    const mine = [...b.utxos].filter((u: any) => String(u.utxo.asset) === q.takerAsset && BigInt(u.utxo.amount) >= want).sort((x: any, y: any) => (BigInt(x.utxo.amount) < BigInt(y.utxo.amount) ? -1 : 1))[0];
    if (!mine) throw new Error(`you need one private ${assetName(q.takerAsset)} note of at least ${fmt(q.takerAsset, want)}`);
    note("building + proving the private transfer…");
    const nk = NullifierKey.fromSecret(unhex(q.nullifierSecret) as any);
    const makerNote = new Utxo({ owner: ShieldedPublicKey.fromBytes(unhex(q.note.owner) as any), asset: q.note.asset as any, mint: Mint.fromRegistry(assets, q.note.asset as any), amount: BigInt(q.note.amount), blinding: unhex(q.note.blinding) as any });
    const theirs = ProofInputUtxo.fromNullifierKey(makerNote, nk), myAddr = me.shieldedAddress();
    const ours = ProofInputUtxo.fromKeypair(mine.utxo, me, { ...(mine.dataHash ? { dataHash: mine.dataHash } : {}), ...(mine.ringDataHash ? { ringDataHash: mine.ringDataHash } : {}) });
    // the proof binds the fee payer: it must be the maker's payer, which pays the network fee
    FOREIGN.add(theirs);
    let t: ConfidentialTransfer;
    try { t = new ConfidentialTransfer(myAddr, [ours, theirs], q.payer as any) } finally { FOREIGN.delete(theirs) }
    const makerAddr = ShieldedAddress.fromBytes(unhex(q.maker) as any);
    t.send(myAddr, q.makerAsset as any, BigInt(q.makerOut));
    t.send(makerAddr, q.takerAsset as any, BigInt(q.takerIn));
    if (BigInt(q.remainder) > 0n) t.send(makerAddr, q.makerAsset as any, BigInt(q.remainder));
    const proofInputs: any = t.sign(me, assets);
    const makerLike: any = { signingPublicKey: () => ShieldedPublicKey.fromBytes(unhex(q.note.owner) as any), nullifierKey: () => nk.clone(), nullifierPublicKey: () => nk.publicKey() };
    const data = await client.proveTransact(proofInputs, [me, makerLike]);
    const payer = createNoopSigner(q.payer as any), signer = me.toSolanaSigner();
    const ix = await transactInstruction({ payer, ownerSigners: [signer, createNoopSigner(q.oneTime as any)], inputTree: client.tree, outputTree: client.tree, data } as any);
    const { value: lifetime } = await client.solanaRpc.getLatestBlockhash().send();
    const tx = await partiallySignTransactionMessageWithSigners(pipe(createTransactionMessage({ version: 1 }),
      m => setTransactionMessageFeePayerSigner(payer, m), m => setTransactionMessageLifetimeUsingBlockhash(lifetime, m),
      m => setTransactionMessageConfig({ computeUnitLimit: 450_000, loadedAccountsDataSizeLimit: 64 * 1024 * 1024 }, m),
      m => appendTransactionMessageInstructions([ix], m)) as any);
    const wire = getBase64EncodedWireTransaction(tx as any);
    note("checking that it will go through…");
    const sim: any = (await client.solanaRpc.simulateTransaction(wire, { encoding: "base64", sigVerify: false, replaceRecentBlockhash: false } as any).send()).value;
    if (sim.err) {
      const logs = (sim.logs || []).join(" ");
      throw new Error(/already|nullifier|spent/i.test(logs) ? "this swap would fail: one of the notes was just spent. Refresh and try again (nothing was sent)"
        : `this swap would fail (nothing was sent): ${big(sim.err).slice(0, 120)}`);
    }
    const outs: any[] = proofInputs.outputs ?? proofInputs.outputUtxos ?? [];
    return { q, tx: wire, blindings: outs.map(o => hex(o.blinding)), mine: noteId(mine.utxo), youGet: BigInt(q.makerOut) };
  }
  /** hands a prepared swap to the maker, which checks it, co-signs last and sends it. Returns the signature, or "" when
   *  the maker gave no clear answer but the user's note is spent (= the swap landed). Throws when nothing moved. */
  async send(p: Prepared, note: (t: string) => void = () => {}): Promise<string> {
    if (Date.now() > p.q.expiresAt) throw new Error("quote expired: ask again (nothing was sent)");
    note("signed by you · the maker checks it and co-signs…");
    try { return (await this.#api("settle", { id: p.q.id, tx: p.tx, blindings: p.blindings })).signature }
    catch (e: any) {
      if (e.untouched) throw new Error(`${e.message} · nothing moved, your funds are untouched`);
      // no clear answer (network, timeout): the user's note tells the truth: spent = the swap landed
      note("no clear answer from the maker: checking whether the swap landed…");
      for (let i = 0; i < 18; i++) {
        const b = await this.balances().catch(() => null);
        if (b && !b.utxos.some((u: any) => noteId(u.utxo) === p.mine)) return "";
        await sleep(5_000);
      }
      throw new Error("the swap did not land: nothing moved, your funds are untouched");
    }
  }
  /** prepare + send in one go (no confirmation step) */
  async swap(q: Quote, note: (t: string) => void = () => {}): Promise<string> { return this.send(await this.prepare(q, note), note) }
}
