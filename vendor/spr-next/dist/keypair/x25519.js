import { x25519 } from "@noble/curves/ed25519.js";
import { checkedBytes, randomBytes } from "./bytes.js";
import { KeypairError } from "./error.js";
import { concatBytes } from "../interface/bytes.js";
/** Tagged X25519 public key with one canonical little-endian u encoding. */
export class X25519PublicKey {
    #bytes;
    constructor(bytes) {
        this.#bytes = bytes;
    }
    static fromBytes(bytes) {
        const key = checkedBytes(bytes, 33, "X25519 public key");
        let u = 0n;
        for (let i = 32; i >= 1; i--)
            u = (u << 8n) | BigInt(key[i] ?? 0);
        if (key[0] !== 4 || u >= (1n << 255n) - 19n) {
            throw new KeypairError("KEYPAIR_INVALID_PUBLIC_KEY");
        }
        return new X25519PublicKey(key);
    }
    equals(other) {
        return this.#bytes.every((b, i) => b === other.#bytes[i]);
    }
    toBytes() {
        return checkedBytes(this.#bytes, 33, "X25519 public key");
    }
    u() {
        return checkedBytes(this.#bytes.subarray(1), 32, "X25519 coordinate");
    }
    /** The u-coordinate used as the public bootstrap view tag. */
    x() {
        return this.u();
    }
}
const SMALL_ORDER_PROBE = new Uint8Array(32).fill(1);
/** X25519 maps a small-order key to zero under every clamped scalar, any viewing key included. */
export function isSmallOrder(key) {
    try {
        x25519.getSharedSecret(SMALL_ORDER_PROBE, key.u()).fill(0);
        return false;
    }
    catch {
        return true;
    }
}
/** RFC 7748 secret for X25519 agreement. ViewingKey clamps its own byte form. */
export class X25519Keypair {
    #secret;
    constructor(secret) {
        this.#secret = secret;
    }
    static generate() {
        const secret = randomBytes(32);
        try {
            return X25519Keypair.fromBytes(secret);
        }
        finally {
            secret.fill(0);
        }
    }
    static fromBytes(bytes) {
        return new X25519Keypair(checkedBytes(bytes, 32, "X25519 secret"));
    }
    #usable() {
        if (this.#secret === undefined)
            throw new KeypairError("KEYPAIR_INVALID_SECRET_KEY");
        return this.#secret;
    }
    publicKey() {
        return X25519PublicKey.fromBytes(concatBytes(Uint8Array.of(4), x25519.getPublicKey(this.#usable())));
    }
    secretBytes() {
        return checkedBytes(this.#usable(), 32, "X25519 secret");
    }
    clone() {
        return X25519Keypair.fromBytes(this.#usable());
    }
    ecdh(peer) {
        const secret = this.#usable();
        try {
            // Noble rejects the all-zero result, including every low-order peer.
            const shared = x25519.getSharedSecret(secret, peer.u());
            try {
                return checkedBytes(shared, 32, "X25519 shared secret");
            }
            finally {
                shared.fill(0);
            }
        }
        catch {
            throw new KeypairError("KEYPAIR_NON_CONTRIBUTORY_KEY");
        }
    }
    destroy() {
        this.#secret?.fill(0);
        this.#secret = undefined;
    }
}
