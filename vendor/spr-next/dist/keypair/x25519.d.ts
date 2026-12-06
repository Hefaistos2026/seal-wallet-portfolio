import { type Bytes32, type Bytes33 } from "./bytes.js";
/** Tagged X25519 public key with one canonical little-endian u encoding. */
export declare class X25519PublicKey {
    #private;
    private constructor();
    static fromBytes(bytes: Uint8Array): X25519PublicKey;
    equals(other: X25519PublicKey): boolean;
    toBytes(): Bytes33;
    u(): Bytes32;
    /** The u-coordinate used as the public bootstrap view tag. */
    x(): Bytes32;
}
/** X25519 maps a small-order key to zero under every clamped scalar, any viewing key included. */
export declare function isSmallOrder(key: X25519PublicKey): boolean;
/** RFC 7748 secret for X25519 agreement. ViewingKey clamps its own byte form. */
export declare class X25519Keypair {
    #private;
    private constructor();
    static generate(): X25519Keypair;
    static fromBytes(bytes: Uint8Array): X25519Keypair;
    publicKey(): X25519PublicKey;
    secretBytes(): Bytes32;
    clone(): X25519Keypair;
    ecdh(peer: X25519PublicKey): Bytes32;
    destroy(): void;
}
