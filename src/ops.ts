// Ops in Seal Wallet (PRIVATE TEST BUILD): the extension's wiring of ops-core (keys from the private wallet's seed,
// proofs on this device with our circuits in WebAssembly, the Helius prover through seal.army, the relayer at
// seal.army/api/ops). Artifacts (circuits + production proving keys) ship inside the extension under ops/.
import { SignedTeePolicy } from "@heliuslabs/spr-next/client";
import init, * as wasm from "./ops-wasm/seal_ops_pool.js";
import { Ops, type OpsNote } from "./ops-core";
import { ORIGIN, onRingSeed } from "./ring";

export { Ops, type OpsNote };
let ops: Ops | null = null, ready: Promise<void> | null = null, seed: Uint8Array | null = null, owner = "";
onRingSeed((s, o) => { seed?.fill(0); seed = s; owner = o; ops?.close(); ops = null; ready = null });

const store = {
  get: async (k: string) => (await chrome.storage.local.get(k))[k],
  set: async (k: string, v: any) => { await chrome.storage.local.set({ [k]: v }) },
};
const artifact = async (c: string, f: string) => new Uint8Array(await (await fetch(chrome.runtime.getURL(`ops/${c}/${f}`))).arrayBuffer());

/** the Ops instance of the open private wallet (open the private wallet first) */
export async function getOps(): Promise<Ops> {
  if (!seed) throw new Error("open your private wallet first");
  if (!ready) {
    ready = (async () => {
      await init({ module_or_path: chrome.runtime.getURL("ops/seal_ops_pool_bg.wasm") });
      const o = new Ops({
        spr: { solanaRpcUrl: `${ORIGIN}/rpc`, indexerUrl: `${ORIGIN}/spr`, proverUrl: `${ORIGIN}/spr`, proofDataSource: "prover", proverTee: SignedTeePolicy.forNetwork("mainnet") },
        relayer: `${ORIGIN}/api/ops`, wasm, artifact: artifact as any, storage: store,
      });
      await o.open(seed!, owner);
      ops = o;
    })();
    ready.catch(() => { ready = null });
  }
  await ready;
  return ops!;
}

// token display: decimals, ticker and image (DAS through seal.army), cached
const meta = new Map<string, { decimals: number; label: string; image: string }>();
const SOL_IMG = "icons/sol.png";
export async function tokenMeta(mint: string) {
  if (mint === "SOL") return { decimals: 9, label: "SOL", image: SOL_IMG };
  let m = meta.get(mint);
  if (!m) {
    const r = await fetch(`${ORIGIN}/rpc`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getAssetBatch", params: { ids: [mint] } }) });
    const a = ((await r.json())?.result || [])[0];
    const sym = a?.content?.metadata?.symbol || a?.token_info?.symbol;
    const img = a?.content?.links?.image || a?.content?.files?.[0]?.cdn_uri || a?.content?.files?.[0]?.uri || "";
    m = { decimals: Number(a?.token_info?.decimals ?? 0), label: sym ? `$${sym}` : mint.slice(0, 4) + "…" + mint.slice(-4), image: /^https:\/\//.test(img) ? img : "" };
    meta.set(mint, m);
  }
  return m;
}
export const units = (v: bigint, decimals: number) => (Number(v) / 10 ** decimals).toLocaleString("en", { maximumFractionDigits: Math.min(decimals, 6) });
export function parseUnits(s: string, decimals: number) {
  const v = String(s).trim(); if (!/^\d+(\.\d+)?$/.test(v)) throw new Error("enter an amount like 0.25");
  const [a, b = ""] = v.split("."); if (b.length > decimals) throw new Error(`at most ${decimals} decimals`);
  return BigInt(a) * 10n ** BigInt(decimals) + BigInt((b + "0".repeat(decimals)).slice(0, decimals) || "0");
}
