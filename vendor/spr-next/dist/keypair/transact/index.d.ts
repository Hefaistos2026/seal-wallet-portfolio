import { type Bytes32 } from "../bytes.js";
/**
 * The transact-proof blinding family. A client samples one private
 * `blindingSeed` per proof; the circuit derives everything else from it and
 * the published nullifier of input slot 0, so a client can disclose
 * `outputBlindingSeed` to a reader without revealing `privateTxBlinding`.
 * Mirrors `spr_program::derivation`.
 */
/** `Poseidon("TXOS", first_nullifier, blinding_seed)`. */
export declare function outputBlindingSeed(firstNullifier: Bytes32, blindingSeed: Bytes32): Bytes32;
/**
 * `Poseidon("TXPB", first_nullifier, secret)`. The transact rails pass the
 * proof's `blindingSeed`; merge passes the owner's right-aligned nullifier
 * secret.
 */
export declare function privateTxBlinding(firstNullifier: Bytes32, secret: Bytes32): Bytes32;
/**
 * `Poseidon("TXOB", first_nullifier, output_blinding_seed, index)`: the
 * blinding of the output in slot `index`, padding slots included. The circuit
 * asserts this for every output, so a reader holding the derived seed and the
 * first nullifier recovers every output blinding.
 */
export declare function transactOutputBlinding(firstNullifier: Bytes32, outputBlindingSeed: Bytes32, index: number): Bytes32;
