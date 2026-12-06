import type { Address, Bytes16, Bytes32 } from "../../interface/types.js";
/** The two output fields a merge proof encrypts for the owner. Rust `MergeOutputPlaintext`. */
export interface MergeOutputPlaintext {
    readonly amount: bigint;
    readonly mint: Address;
}
export type MergeOutputCiphertext = readonly [Bytes32, Bytes32, Bytes32];
/** Bytes of the encrypted part of a merge output body: the salt, then the ciphertext. */
export declare const MERGE_OUTPUT_BODY_LENGTH: number;
/** The shared mint encoding used by the cipher and the merge prover inputs. */
export declare function mergeMintChunks(mint: Address): readonly [bigint, bigint];
/**
 * The ciphertext a merge instruction carries: element `i` of the plaintext
 * plus `mergeOutputPads(key, salt)[i]` in the BN254 scalar field. `key` is the
 * wallet's `mergeOutputKey` answer and `salt` must be fresh per proof. Mirrors
 * Rust `MergeOutputPlaintext::encrypt`.
 */
export declare function encryptMergeOutput(plaintext: MergeOutputPlaintext, key: Bytes32, salt: Bytes16): MergeOutputCiphertext;
/**
 * Decrypts `salt || ciphertext` with the per-merge key. The cipher is
 * unauthenticated: an element outside its slot's range is how a ciphertext
 * addressed to another key shows up, and it fails closed. The caller still
 * checks the rebuilt output against the published commitment. Mirrors Rust
 * `MergeOutputPlaintext::decrypt`.
 */
export declare function decryptMergeOutput(body: Uint8Array, key: Bytes32): MergeOutputPlaintext;
/**
 * A merge output's data slot, as Rust `encode_merge_output_data` and the
 * indexer rebuild it from the merge instruction: `VerifiablyEncrypted(scheme ||
 * salt || ciphertext)` for a default merge, whose proof binds the ciphertext,
 * and `Encrypted(scheme || ring_data_hash || salt || ciphertext)` for a ring
 * merge, whose proof does not.
 */
export declare function encodeMergeOutputData(input: Readonly<{
    salt: Bytes16;
    ciphertext: MergeOutputCiphertext;
    ringDataHash?: Bytes32;
}>): Uint8Array;
/** The encrypted body of a merge output slot. */
export type MergeOutputBody = Readonly<{
    ringDataHash?: Bytes32;
    encrypted: Uint8Array;
}>;
/**
 * Reads a merge output slot's payload: `undefined` for any other scheme, a
 * payload that does not decode, or an encoding other than the one
 * [`mergeOutputDataEncoding`] gives the body's shape (a ring merge body is led
 * by its ring data hash). A ring merge ciphertext is unverified, so the caller
 * must check the decrypted output against the published commitment.
 */
export declare function readMergeOutputBody(payload: Uint8Array): MergeOutputBody | undefined;
/**
 * Splits a merge output body (after the scheme byte) into the `merge_ring`
 * output ring data hash and the encrypted part. `undefined` for any other length.
 */
export declare function splitMergeOutputBody(body: Uint8Array): MergeOutputBody | undefined;
