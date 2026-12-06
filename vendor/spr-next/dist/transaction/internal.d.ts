import type { Address, Bytes16, Bytes32, Bytes33 } from "../interface/types.js";
export { hashBytes } from "../hasher/index.js";
export { sha256Be } from "../keypair/hash.js";
export declare const ZERO_32: Bytes32;
export declare const U64_MAX = 18446744073709551615n;
export declare function copy<T extends Uint8Array>(bytes: T): T;
export declare function checked<T extends Uint8Array>(bytes: Uint8Array | T, length: number, name: string): T;
export declare function checkU64(value: bigint, name: string): bigint;
export declare function bigIntBytes(value: bigint, length?: number): Uint8Array;
export declare function rightAlign(bytes: Uint8Array): Bytes32;
export declare function poseidon(inputs: readonly Uint8Array[]): Bytes32;
export declare function commitmentPoseidon(inputs: readonly Uint8Array[]): Bytes32;
export declare function hashChain(values: readonly Bytes32[]): Bytes32;
/**
 * Folds `Poseidon(h, v)` over the nonzero entries in order, starting from the
 * first nonzero entry; a chain with no nonzero entry is zero. Zero entries are
 * skipped, so padding positions do not change the result. Mirrors Rust
 * `create_nonzero_hash_chain_from_slice`.
 */
export declare function nonZeroHashChain(values: readonly Bytes32[]): Bytes32;
/**
 * Folds three elements per Poseidon call. The fold carries no length tag, so it
 * is injective only over the fixed-length public-input chains of one circuit.
 */
export declare function hashChain4(values: readonly Bytes32[]): Bytes32;
export declare function rightHashChain(values: readonly Bytes32[]): Bytes32;
export declare function random16(): Bytes16;
export declare function decodeAddress(address: Address): Bytes32;
export declare function encodeAddress(bytes: Uint8Array): Address;
export declare function checked33(bytes: Uint8Array): Bytes33;
