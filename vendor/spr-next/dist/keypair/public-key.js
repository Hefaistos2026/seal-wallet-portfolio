import { getAddressEncoder } from "@solana/kit";
import { checkedBytes, copyBytes } from "./bytes.js";
import { SHIELDED_PUBLIC_KEY_LENGTH, SIGNATURE_TYPE_PDA } from "./constants.js";
import { solanaOwnerIdentity } from "../hasher/index.js";
import { KeypairError, wrapKeypairError } from "./error.js";
const addressEncoder = getAddressEncoder();
function pdaBytes(address) {
    if (typeof address !== "string")
        return checkedBytes(address, 32, "PDA address");
    try {
        return checkedBytes(new Uint8Array(addressEncoder.encode(address)), 32, "PDA address");
    }
    catch (error) {
        throw wrapKeypairError("KEYPAIR_INVALID_PUBLIC_KEY", error, { reason: "pdaAddress" });
    }
}
export class ShieldedPublicKey {
    #bytes;
    #ownerHash;
    constructor(bytes) {
        this.#bytes = bytes;
    }
    static zeroed() {
        return new ShieldedPublicKey(new Uint8Array(SHIELDED_PUBLIC_KEY_LENGTH));
    }
    static fromEd25519(publicKey) {
        const bytes = new Uint8Array(SHIELDED_PUBLIC_KEY_LENGTH);
        bytes[0] = 1;
        bytes.set(checkedBytes(publicKey, 32, "Ed25519 public key"), 1);
        return new ShieldedPublicKey(bytes);
    }
    /** Mirrors Rust `PublicKey::from_pda`. */
    static fromPda(address) {
        const bytes = new Uint8Array(SHIELDED_PUBLIC_KEY_LENGTH);
        bytes[0] = SIGNATURE_TYPE_PDA;
        bytes.set(pdaBytes(address), 1);
        return new ShieldedPublicKey(bytes);
    }
    static fromBytes(bytes) {
        const owned = checkedBytes(bytes, SHIELDED_PUBLIC_KEY_LENGTH, "shielded public key");
        if (owned[0] === 1 || owned[0] === SIGNATURE_TYPE_PDA) {
            if (owned[SHIELDED_PUBLIC_KEY_LENGTH - 1] !== 0) {
                throw new KeypairError("KEYPAIR_INVALID_PUBLIC_KEY", { reason: "nonzeroPadding" });
            }
        }
        else {
            throw new KeypairError("KEYPAIR_INVALID_SIGNATURE_TYPE", { prefix: owned[0] ?? 0 });
        }
        return new ShieldedPublicKey(owned);
    }
    toBytes() {
        return copyBytes(this.#bytes);
    }
    /** Mirrors the derived `PartialEq` on Rust's `PublicKey`: all 34 tagged bytes. */
    equals(other) {
        const left = this.#bytes;
        const right = other.#bytes;
        return left.length === right.length && left.every((byte, index) => byte === right[index]);
    }
    isZero() {
        return this.#bytes.every((byte) => byte === 0);
    }
    signatureType() {
        if (this.#bytes[0] === 1)
            return "ed25519";
        if (this.#bytes[0] === SIGNATURE_TYPE_PDA)
            return "pda";
        throw new KeypairError("KEYPAIR_INVALID_SIGNATURE_TYPE", { prefix: this.#bytes[0] ?? 0 });
    }
    confidentialViewTag() {
        this.signatureType();
        return copyBytes(this.#bytes.subarray(1, 33));
    }
    /** The Solana-tagged owner identity bound by the proof and shielded pool. */
    ownerProofInputHash() {
        this.#ownerHash ??= solanaOwnerIdentity(this.confidentialViewTag());
        return copyBytes(this.#ownerHash);
    }
    ed25519() {
        if (this.signatureType() !== "ed25519") {
            throw new KeypairError("KEYPAIR_INVALID_SIGNATURE_TYPE", { expected: "ed25519" });
        }
        return copyBytes(this.#bytes.subarray(1, 33));
    }
    pda() {
        if (this.signatureType() !== "pda") {
            throw new KeypairError("KEYPAIR_INVALID_SIGNATURE_TYPE", { expected: "pda" });
        }
        return copyBytes(this.#bytes.subarray(1, 33));
    }
}
