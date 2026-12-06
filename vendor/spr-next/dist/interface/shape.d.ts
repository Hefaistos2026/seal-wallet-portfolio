export type Shape = Readonly<{
    inputs: number;
    outputs: number;
}>;
/**
 * Shapes the SPP prover has keys for, ordered by proving cost so the first
 * shape that fits is the cheapest. Mirrors Rust `SPP_SUPPORTED_SHAPES`.
 */
export declare const SPP_SUPPORTED_SHAPES: readonly Shape[];
/**
 * Shapes the in-circuit EdDSA confidential rail has keys for, ordered by
 * proving cost. Mirrors Rust `CONFIDENTIAL_EDDSA_SHAPES`.
 */
export declare const CONFIDENTIAL_EDDSA_SHAPES: readonly Shape[];
/** The widest input count of any supported shape, Rust `MAX_TRANSACT_INPUTS`. */
export declare const MAX_TRANSACT_INPUTS: number;
/**
 * Square widths the ring authority rail has keys for, ascending, mirroring Rust
 * `RING_AUTHORITY_WIDTHS`.
 */
export declare const RING_AUTHORITY_WIDTHS: readonly number[];
/** The widest authority-rail transfer, inputs and outputs alike. */
export declare const RING_AUTHORITY_MAX_WIDTH: number;
/** The narrowest authority width holding `width` slots, undefined above the widest. */
export declare function ringAuthorityWidth(width: number): number | undefined;
/** Distinct addresses one transaction can carry, `solana_message::v1::MAX_ADDRESSES`. */
export declare const MAX_TRANSACTION_ADDRESSES = 64;
/**
 * Addresses every transact needs besides its nullifier accounts and owner
 * signers: payer, input tree (the output tree may coincide with it), the
 * shielded-pool program and the system program.
 */
export declare const FIXED_TRANSACT_ADDRESSES = 4;
/**
 * Owner signer slots the public signer vector reserves for `inputs` inputs: one
 * per input, capped by the addresses a transaction has left after the fixed
 * accounts and one nullifier account per input.
 */
export declare function ownerSignerSlots(inputs: number): number;
/**
 * Slots in the public signer vector: the unique Ed25519 and PDA owners of
 * inputs and of outputs that carry data, zero padded. The payer holds no slot of its own; the extra slot covers an owner
 * that also pays, which costs no additional transaction address.
 */
export declare function signerWidth(shape: Shape): number;
export declare function selectSppShape(inputs: number, outputs: number): Shape;
/** Whether the in-circuit EdDSA rail has keys for `shape`, Rust `Shape::is_confidential_eddsa`. */
export declare function isConfidentialEddsaShape(shape: Shape): boolean;
/** Whether the signer, ring and ring authority rails have keys for `shape`, Rust `Shape::is_supported`. */
export declare function isSppShape(shape: Shape): boolean;
/** Whether some transact rail has keys for `shape`, Rust `is_transact_shape`. */
export declare function isTransactShape(shape: Shape): boolean;
/** The cheapest in-circuit EdDSA shape holding `inputs` and `outputs`. */
export declare function selectConfidentialEddsaShape(inputs: number, outputs: number): Shape;
export declare function validateSppShape(inputs: number, outputs: number, declared: Shape): Shape;
