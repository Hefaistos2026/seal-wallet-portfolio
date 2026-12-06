import { checkedBytes, copyBytes } from "./bytes.js";
import { BLINDING_LENGTH } from "./constants.js";
import { KeypairError } from "./error.js";
import { poseidon } from "./poseidon.js";
import { rightAlign } from "../interface/bytes.js";
/** Poseidon over the commitment, the blinding and the right-aligned secret: the one nullifier derivation. */
function deriveNullifier(utxoHash, blinding, secret) {
    const hash = checkedBytes(utxoHash, 32, "UTXO hash");
    const blind = checkedBytes(blinding, 32, "blinding");
    return poseidon([hash, blind, secret]);
}
/**
 * The nullifier of an unused proof slot: the derivation under an all-zero
 * secret, which no wallet holds, so it can be computed and checked without a
 * key. The circuit expects it on every slot marked dummy.
 */
export function zeroKeyNullifier(utxoHash, blinding) {
    return deriveNullifier(utxoHash, blinding, new Uint8Array(32));
}
export class NullifierKey {
    #secret;
    #destroyed = false;
    constructor(secret) {
        this.#secret = secret;
    }
    static fromSecret(bytes) {
        return new NullifierKey(checkedBytes(bytes, BLINDING_LENGTH, "nullifier secret"));
    }
    publicKey() {
        this.#assertUsable();
        return poseidon([rightAlign(this.#secret)]);
    }
    nullifier(utxoHash, blinding) {
        this.#assertUsable();
        return deriveNullifier(utxoHash, blinding, rightAlign(this.#secret));
    }
    /** An independent copy of the key; destroying either leaves the other usable. */
    clone() {
        this.#assertUsable();
        return new NullifierKey(copyBytes(this.#secret));
    }
    secretBytes() {
        this.#assertUsable();
        return copyBytes(this.#secret);
    }
    destroy() {
        this.#secret.fill(0);
        this.#destroyed = true;
    }
    #assertUsable() {
        if (this.#destroyed) {
            throw new KeypairError("KEYPAIR_INVALID_SECRET_KEY", { reason: "destroyed" });
        }
    }
}
