// Seed phrase, Solana key derivation and the encrypted vault. Pure functions: no storage, no network.
import { generateMnemonic, mnemonicToSeedSync, validateMnemonic } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english";
import { hmac } from "@noble/hashes/hmac.js";
import { sha512 } from "@noble/hashes/sha2.js";
import { scryptAsync } from "@noble/hashes/scrypt.js";
import { ed25519 } from "@noble/curves/ed25519.js";

export const newMnemonic = () => generateMnemonic(wordlist, 256);   // 24 words = 256 bits of entropy from crypto.getRandomValues
export const isMnemonic = (m: string) => validateMnemonic(normalize(m), wordlist);
export const normalize = (m: string) => m.trim().toLowerCase().split(/\s+/).join(" ");

// SLIP-0010 ed25519, hardened only: m/44'/501'/account'/0' (the Phantom / Solflare default path)
export function solanaSecret(mnemonic: string, account = 0): Uint8Array {
  const seed = mnemonicToSeedSync(normalize(mnemonic));
  let I = hmac(sha512, new TextEncoder().encode("ed25519 seed"), seed);
  for (const i of [44, 501, account, 0]) {
    const data = new Uint8Array(37); data.set(I.slice(0, 32), 1);
    new DataView(data.buffer).setUint32(33, (i | 0x80000000) >>> 0);
    I = hmac(sha512, I.slice(32), data);
  }
  seed.fill(0);
  return I.slice(0, 32);
}
// the hardened node m/44'/501' (key 32 || chain code 32): kept in session memory while unlocked, so more accounts can be
// derived (m/44'/501'/i'/0') without asking for the password again
export function purposeNode(mnemonic: string): Uint8Array {
  const seed = mnemonicToSeedSync(normalize(mnemonic));
  let I = hmac(sha512, new TextEncoder().encode("ed25519 seed"), seed);
  for (const i of [44, 501]) I = child(I, i);
  seed.fill(0);
  return I;
}
function child(I: Uint8Array, i: number) {
  const data = new Uint8Array(37); data.set(I.slice(0, 32), 1);
  new DataView(data.buffer).setUint32(33, (i | 0x80000000) >>> 0);
  return hmac(sha512, I.slice(32), data);
}
export function accountSecret(node: Uint8Array, account: number): Uint8Array { const I = child(child(node, account), 0); try { return I.slice(0, 32) } finally { I.fill(0) } }
export const publicKeyOf = (secret: Uint8Array) => ed25519.getPublicKey(secret);
export const sign = (secret: Uint8Array, msg: Uint8Array) => ed25519.sign(msg, secret);
// Solana / Phantom private key export format: base58 of secret(32) || public(32)
export const exportKey = (secret: Uint8Array) => { const k = new Uint8Array(64); k.set(secret); k.set(publicKeyOf(secret), 32); try { return b58(k) } finally { k.fill(0) } };

// base58 (addresses)
const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
export function b58(bytes: Uint8Array): string {
  let n = 0n; for (const b of bytes) n = n * 256n + BigInt(b);
  let s = ""; while (n > 0n) { s = B58[Number(n % 58n)] + s; n /= 58n }
  for (const b of bytes) { if (b) break; s = "1" + s }
  return s;
}

// vault: scrypt(password) -> AES-256-GCM over the mnemonic
export type Vault = { v: 1; kdf: { N: number; r: number; p: number; salt: string }; iv: string; ct: string };
const hex = (b: Uint8Array) => Array.from(b, x => x.toString(16).padStart(2, "0")).join("");
const unhex = (s: string) => Uint8Array.from(s.match(/../g)!.map(x => parseInt(x, 16)));
async function aesKey(password: string, salt: Uint8Array, N: number, r: number, p: number) {
  const raw = await scryptAsync(new TextEncoder().encode(password), salt, { N, r, p, dkLen: 32 });
  try { return await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]) } finally { raw.fill(0) }
}
export async function seal(mnemonic: string, password: string): Promise<Vault> {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12)), N = 2 ** 15, r = 8, p = 1;
  const key = await aesKey(password, salt, N, r, p);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(normalize(mnemonic))));
  return { v: 1, kdf: { N, r, p, salt: hex(salt) }, iv: hex(iv), ct: hex(ct) };
}
export async function open(v: Vault, password: string): Promise<string> {
  const key = await aesKey(password, unhex(v.kdf.salt), v.kdf.N, v.kdf.r, v.kdf.p);
  try { return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unhex(v.iv) }, key, unhex(v.ct))) }
  catch { throw new Error("wrong password") }
}
