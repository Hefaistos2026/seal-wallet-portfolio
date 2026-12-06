import { type Bytes31, type Bytes32 } from "./bytes.js";
/**
 * The nullifier of an unused proof slot: the derivation under an all-zero
 * secret, which no wallet holds, so it can be computed and checked without a
 * key. The circuit expects it on every slot marked dummy.
 */
export declare function zeroKeyNullifier(utxoHash: Bytes32, blinding: Bytes32): Bytes32;
export declare class NullifierKey {
    #private;
    private constructor();
    static fromSecret(bytes: Bytes31): NullifierKey;
    publicKey(): Bytes32;
    nullifier(utxoHash: Bytes32, blinding: Bytes32): Bytes32;
    /** An independent copy of the key; destroying either leaves the other usable. */
    clone(): NullifierKey;
    secretBytes(): Bytes31;
    destroy(): void;
}
