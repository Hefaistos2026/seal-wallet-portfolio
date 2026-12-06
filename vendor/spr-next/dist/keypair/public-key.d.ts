import { type Address } from "@solana/kit";
import { type Bytes32, type Bytes34 } from "./bytes.js";
/** Wire type 0 remains reserved and cannot construct an owner key. */
export type SignatureType = "ed25519" | "pda";
export type ViewTag = Bytes32;
export declare class ShieldedPublicKey {
    #private;
    private constructor();
    static zeroed(): ShieldedPublicKey;
    static fromEd25519(publicKey: Bytes32): ShieldedPublicKey;
    /** Mirrors Rust `PublicKey::from_pda`. */
    static fromPda(address: Bytes32 | Address): ShieldedPublicKey;
    static fromBytes(bytes: Bytes34): ShieldedPublicKey;
    toBytes(): Bytes34;
    /** Mirrors the derived `PartialEq` on Rust's `PublicKey`: all 34 tagged bytes. */
    equals(other: ShieldedPublicKey): boolean;
    isZero(): boolean;
    signatureType(): SignatureType;
    confidentialViewTag(): ViewTag;
    /** The Solana-tagged owner identity bound by the proof and shielded pool. */
    ownerProofInputHash(): Bytes32;
    ed25519(): Bytes32;
    pda(): Bytes32;
}
