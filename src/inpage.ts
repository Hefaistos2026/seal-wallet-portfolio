// Runs in the web page (MAIN world): registers "seal.army" as a Wallet Standard wallet, so seal.army and any Solana site
// can connect to it like Phantom. It holds no keys: every request goes through content.ts to the background, which opens
// an approval window. Messages are tagged so other page scripts can't pose as the extension's answers (nonce per request).
import icon from "../static/icons/48.png";
type Acc = { address: string; publicKey: Uint8Array; chains: readonly string[]; features: readonly string[] };
const CHAINS = ["solana:mainnet"] as const, FEATS = ["solana:signTransaction", "solana:signMessage", "solana:signAndSendTransaction"] as const;
const pending = new Map<string, { ok: (v: any) => void; bad: (e: any) => void }>();
window.addEventListener("message", e => {
  if (e.source !== window || e.data?.src !== "seal-army-content") return;
  const p = pending.get(e.data.id); if (!p) return; pending.delete(e.data.id);
  if (e.data.error) p.bad(new Error(e.data.error)); else p.ok(e.data.result);
});
function call(method: string, params: any = {}): Promise<any> {
  const id = crypto.randomUUID();
  return new Promise((ok, bad) => { pending.set(id, { ok, bad }); window.postMessage({ src: "seal-army-page", id, method, params }, location.origin) });
}
const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function unb58(s: string) { let n = 0n; for (const c of s) n = n * 58n + BigInt(B58.indexOf(c)); const out: number[] = []; while (n > 0n) { out.unshift(Number(n % 256n)); n /= 256n } for (const c of s) { if (c !== "1") break; out.unshift(0) } return new Uint8Array(out) }
const toHex = (b: Uint8Array) => Array.from(b, x => x.toString(16).padStart(2, "0")).join("");
const fromHex = (h: string) => Uint8Array.from(h.match(/../g)!.map(x => parseInt(x, 16)));

let accounts: Acc[] = [];
const listeners: Record<string, ((...a: any[]) => void)[]> = { change: [] };
const account = (address: string): Acc => ({ address, publicKey: unb58(address), chains: CHAINS, features: FEATS });
const wallet = {
  version: "1.0.0" as const, name: "Seal Wallet", icon: icon as `data:image/png;base64,${string}`, chains: CHAINS,
  get accounts() { return accounts },
  features: {
    "standard:connect": { version: "1.0.0", connect: async (input?: { silent?: boolean }) => {
      const r = await call("connect", { silent: !!input?.silent });
      if (r?.address) { accounts = [account(r.address)]; listeners.change.forEach(f => f({ accounts })) }
      return { accounts };
    } },
    "standard:disconnect": { version: "1.0.0", disconnect: async () => { await call("disconnect"); accounts = []; listeners.change.forEach(f => f({ accounts })) } },
    "standard:events": { version: "1.0.0", on: (ev: string, f: any) => { (listeners[ev] ||= []).push(f); return () => { listeners[ev] = listeners[ev].filter(x => x !== f) } } },
    "solana:signMessage": { version: "1.0.0", signMessage: async (...inputs: { account: Acc; message: Uint8Array }[]) =>
      Promise.all(inputs.map(async i => { const r = await call("signMessage", { address: i.account.address, message: toHex(i.message) }); return { signedMessage: i.message, signature: fromHex(r.signature) } })) },
    "solana:signTransaction": { version: "1.0.0", supportedTransactionVersions: ["legacy", 0] as const, signTransaction: async (...inputs: { account: Acc; transaction: Uint8Array; chain?: string }[]) =>
      Promise.all(inputs.map(async i => ({ signedTransaction: fromHex((await call("signTransaction", { address: i.account.address, tx: toHex(i.transaction), chain: i.chain })).tx) }))) },
    "solana:signAndSendTransaction": { version: "1.0.0", supportedTransactionVersions: ["legacy", 0] as const, signAndSendTransaction: async (...inputs: { account: Acc; transaction: Uint8Array; chain?: string }[]) =>
      Promise.all(inputs.map(async i => ({ signature: unb58((await call("signAndSendTransaction", { address: i.account.address, tx: toHex(i.transaction), chain: i.chain })).signature) }))) },
  },
};
// Wallet Standard registration (same handshake as @wallet-standard/wallet registerWallet)
const register = ({ register }: any) => register(wallet);
try { window.dispatchEvent(new CustomEvent("wallet-standard:register-wallet", { detail: register })) } catch {}
try { window.addEventListener("wallet-standard:app-ready", (e: any) => register(e.detail)) } catch {}
