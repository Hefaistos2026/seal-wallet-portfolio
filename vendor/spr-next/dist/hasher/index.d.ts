export type HasherFailureCode = "NotInitialized" | "InvalidNumFields" | "InvalidInputLength" | "Poseidon";
/** @internal No barrel exports it. */
export declare class HasherFailure extends Error {
    readonly code: HasherFailureCode;
    constructor(code: HasherFailureCode, message: string);
}
/** Every Poseidon input and output is below it. */
export declare const BN254_SCALAR_ORDER = 21888242871839275222246405745257275088548364400416034343698204186575808495617n;
/** `a + b` in the BN254 scalar field, for the additive Poseidon-pad ciphers. */
export declare function fieldAdd(a: bigint, b: bigint): bigint;
/** `a - b` in the BN254 scalar field. */
export declare function fieldSub(a: bigint, b: bigint): bigint;
/** The widest digest supported by both the runtime and the Solana verifier. */
export declare const MAX_POSEIDON_INPUTS: 12;
/** Initializes the scalar field. Round constants for each width are generated on first use. */
export declare function initializePoseidon(): Promise<void>;
/** Whether `poseidon` can be called. */
export declare function isPoseidonInitialized(): boolean;
/** @internal Clears the field and cached permutations for initialization tests. */
export declare function resetPoseidonForTests(): void;
/** Hashes one to twelve unsigned big-endian field elements. */
export declare function poseidon(inputs: readonly Uint8Array[]): Uint8Array;
/** Packs fixed-size bytes into 31-byte fields and folds them like Rust `hash_bytes`. */
export declare function hashBytes(bytes: Uint8Array): Uint8Array;
/** Algorithm tag of an Ed25519 or PDA owner identity, `'S'`. */
export declare const SOLANA_OWNER_TAG = 83;
/** Hashes the Solana owner tag with a fixed-width identity key. */
export declare function solanaOwnerIdentity(key: Uint8Array): Uint8Array;
