import { type Bytes31, type Bytes32 } from "./bytes.js";
import { X25519PublicKey } from "./x25519.js";
export declare const DST_X25519_VIEW_ROOT = "TSPP/view_root/x25519/v1";
export declare const INFO_NF_KEY_ED25519 = "TSPP/nf_key/ed25519/v1";
export declare const INFO_VIEW_KEY_ED25519_X25519 = "TSPP/view_key/ed25519/x25519/v1";
export declare const INFO_TX_VIEWING_X25519 = "TSPP/tx_viewing/x25519/v1";
export declare const INFO_SENDER_VIEW_TAG_SECRET = "TSPP/sender_view_tag";
export declare const INFO_RECIPIENT_VIEW_TAG_SECRET = "TSPP/recipient_view_tag";
export declare const INFO_SENDER_VIEW_TAG_PREFIX = "TSPP/sender_view_tag/";
export declare const INFO_RECIPIENT_REQUEST_VIEW_TAG_PREFIX = "TSPP/recipient_request_view_tag/";
export declare const INFO_PAIR_DOMAIN_PREFIX = "TSPP/pair-domain/";
export declare const INFO_PAIR_HINT_PREFIX = "TSPP/pair-hint/";
export declare const ED25519_DERIVATION_MSG = "TSPP/derive/v1";
export declare const DERIVATION_PAYLOAD_PREFIX = "TSPP/derive/";
export declare const OFFCHAIN_MESSAGE_MAGIC: Uint8Array<ArrayBuffer>;
/** `sha256(ED25519_DERIVATION_MSG)`, pinned by a test. */
export declare const TSPP_APPLICATION_DOMAIN: Uint8Array<ArrayBuffer>;
export declare const HPKE_PREFIX = "TSPP/hpke/";
export declare const ENC_INFO_TRANSFER = "TSPP/tx";
export declare const ENC_INFO_RING_DEPOSIT = "TSPP/ring_deposit";
export declare const MERGE_INFO: Uint8Array<ArrayBuffer>;
export declare const DOM_SEP_SILO = 1414353737;
export declare const DOM_SEP_KEY = 1414353739;
export declare const DOM_SEP_NONCE = 1414353742;
export declare const DOMAIN_MERGE_OUTPUT_BLINDING_V1 = 1414352706;
export declare const DOMAIN_MERGE_DUMMY_NULLIFIER = 1414349902;
export declare const DOMAIN_MERGE_OUTPUT_KEY = 1414352715;
export declare const DOMAIN_MERGE_OUTPUT_CIPHERTEXT = 1414352707;
/** `"TXOS"`: the seed every transact output blinding derives from. */
export declare const DOMAIN_TRANSACT_OUTPUT_BLINDING_SEED_V1 = 1415073619;
/** `"TXOB"`: one transact output blinding per output slot. */
export declare const DOMAIN_TRANSACT_OUTPUT_BLINDING_V1 = 1415073602;
/** `"TXPB"`: the blinding that keeps the private transaction hash unguessable. */
export declare const DOMAIN_PRIVATE_TX_BLINDING_V1 = 1415073858;
/**
 * Solana off-chain message v0: magic || version=0 || application_domain ||
 * format=0 (restricted ASCII) || signer_count=1 || signer || len u16 LE ||
 * payload. This is the exact byte string the eddsa rail signs.
 */
export declare function ed25519DerivationMessage(signerPublicKey: Bytes32): Uint8Array;
/**
 * True when signing `message` would produce a derivation seed: the payload,
 * bare or off-chain encoded, begins with `DERIVATION_PAYLOAD_PREFIX`.
 */
export declare function isDerivationInput(message: Uint8Array): boolean;
/** Normalizes a viewing secret to the one byte string encrypted by the circuit. */
export declare function clampViewingSecret(secret: Uint8Array): Bytes32;
/** ECDH rejects low-order peers through Noble's all-zero check. */
export declare function x25519Ecdh(secret: Uint8Array, peer: X25519PublicKey): Uint8Array;
export declare function hkdfExtract(ikm: Uint8Array): Uint8Array;
export declare function hkdfExpandPrk(prk: Uint8Array, info: Uint8Array, length: number): Uint8Array;
export declare function hkdfExpand(salt: Uint8Array | undefined, ikm: Uint8Array, info: Uint8Array, length: number): Uint8Array;
/**
 * Derives viewing roles directly from the canonical secret with a domain salt.
 * Raw ECDH cannot expose this input. A fixed-peer agreement would be recoverable
 * by querying a multiple of that peer and inverting the multiplication.
 */
export declare function viewRoot(secret: Uint8Array): Uint8Array;
/** A zero byte then 31 HKDF bytes, `info = prefix || u64_be(counter)`. */
export declare function counterViewTag(ikm: Uint8Array, prefix: string, counter: bigint): Bytes32;
/** Mirrors Rust `pair_domain`, `rPubkey` is the recipient's key on both sides. */
export declare function pairDomain(shared: Uint8Array, rPubkey: X25519PublicKey): Uint8Array;
export type Rail = "ed25519";
/** An ed25519 `derivationSeed` is the RFC 8032 signature over the derivation message. */
export declare const ED25519_SEED_LEN = 64;
/**
 * Checks a `derivationSeed` against its rail's width and returns a copy, so the
 * caller can clear the returned buffer without touching its own.
 *
 * Use this at any boundary that accepts a seed produced elsewhere -- a hardware
 * signer, a remote custodian -- rather than a bare length check, so the failure
 * mirrors Rust's `InvalidDerivationSeed`.
 */
export declare function checkedDerivationSeed<T extends Uint8Array>(seed: Uint8Array | T, rail: Rail): T;
export interface RoleSecrets {
    readonly nullifierSecret: Bytes31;
    readonly viewingSecret: Bytes32;
}
/**
 * One HKDF-Extract over the derivation seed, then one Expand per role with the
 * role's tag, mirroring Rust's `RoleExpansion`. Every keypair constructor funnels
 * through this. The PRK and both role secrets live only for the synchronous
 * `use` callback and are wiped when it settles, copy what outlives it.
 */
export declare function roleExpansion<T>(seed: Uint8Array, rail: Rail, use: (roles: RoleSecrets) => T): T;
