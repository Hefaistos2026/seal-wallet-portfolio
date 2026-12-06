import { type Bytes32 } from "../bytes.js";
import type { NullifierKey } from "../nullifier-key.js";
export declare const MERGE_INFO: Uint8Array<ArrayBufferLike>;
/**
 * Mirrors `spr_keypair::symmetric_apply`: the Poseidon key schedule over a
 * pre-shared secret, then AES-256-CTR. Encryption and decryption are the same
 * operation, so applying it twice returns the input.
 */
export declare function symmetricApply(sharedSecret: Uint8Array, info: Uint8Array, data: Uint8Array): Uint8Array;
export declare function mergeOutputBlinding(nullifierKey: NullifierKey, firstNullifier: Bytes32): Bytes32;
/**
 * The per-merge key of the output ciphertext, `Poseidon("TMOK",
 * nullifier_secret, first_nullifier)`: separated by the first nullifier so no
 * two merges share a key. Mirrors Rust `merge_output_key`.
 */
export declare function mergeOutputKey(nullifierKey: NullifierKey, firstNullifier: Bytes32): Bytes32;
/** Field elements in a merge output ciphertext: the amount and two mint chunks. */
export declare const MERGE_OUTPUT_CIPHERTEXT_ELEMENTS = 3;
/**
 * The output ciphertext pads, `Poseidon("TMOC", key, salt, i)`: element `i`
 * of the plaintext is added to pad `i` in the BN254 scalar field. Mirrors Rust
 * `pads` in `instructions/merge/serialization.rs` and the circuit's `PoseidonCtr`.
 */
export declare function mergeOutputPads(key: Bytes32, salt: Uint8Array): readonly [bigint, bigint, bigint];
/**
 * The private transaction blinding of a merge, `Poseidon("TXPB",
 * first_nullifier, nullifier_secret)`: merge has no blinding seed, the owner's
 * nullifier secret takes its place. Mirrors Rust `merge_private_tx_blinding`.
 */
export declare function mergePrivateTxBlinding(nullifierKey: NullifierKey, firstNullifier: Bytes32): Bytes32;
export declare function mergeDummyNullifier(nullifierKey: NullifierKey, firstNullifier: Bytes32, slotIndex: number): Bytes32;
