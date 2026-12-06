import { type Bytes16, type Bytes32 } from "./bytes.js";
import { type ViewTag } from "./public-key.js";
import type { ViewingKeyLike } from "./shielded.js";
import { X25519PublicKey } from "./x25519.js";
export type Salt = Bytes16;
/** Mirrors Rust `SharedViewTags`. */
export declare class SharedViewTags {
    #private;
    /** @internal Takes ownership of `domain`. */
    constructor(domain: Uint8Array);
    /** `recipient_shared_view_tag` of transfer `i`. */
    tag(i: bigint): ViewTag;
    destroy(): void;
}
export declare class ViewingKey implements ViewingKeyLike {
    #private;
    private constructor();
    static generate(): ViewingKey;
    static fromBytes(bytes: Bytes32): ViewingKey;
    /**
     * The viewing key of the wallet whose ed25519 `derivationSeed` is the
     * signature over `ed25519DerivationMessage(publicKey)`. Same key as
     * `LocalShieldedKeys.fromDerivationSeed` holds, without the nullifier key,
     * so nothing here hashes.
     */
    static fromDerivationSeed(derivationSeed: Uint8Array): ViewingKey;
    publicKey(): X25519PublicKey;
    /** An independent copy of the key; destroying either leaves the other usable. */
    clone(): ViewingKey;
    secretBytes(): Bytes32;
    ecdh(counterparty: X25519PublicKey): Bytes32;
    recipientBootstrapViewTag(): ViewTag;
    /** Mirrors Rust `get_sender_view_tag`. */
    senderViewTag(txCount: bigint): ViewTag;
    /** Mirrors Rust `get_recipient_request_view_tag`. */
    recipientRequestViewTag(requestCount: bigint): ViewTag;
    /** Mirrors Rust `send_shared_view_tags`. */
    sendSharedViewTags(recipient: X25519PublicKey): SharedViewTags;
    /** Mirrors Rust `recipient_shared_view_tags`. */
    recipientSharedViewTags(sender: X25519PublicKey): SharedViewTags;
    transactionViewingKey(firstNullifier: Bytes32): ViewingKey;
    encryptSlot(recipientPublicKey: X25519PublicKey, plaintext: Uint8Array, salt: Salt, slotIndex: number): Uint8Array;
    decryptUtxo(ciphertext: Uint8Array, txViewingPublicKey: X25519PublicKey, salt: Salt, slotIndex: number): Uint8Array;
    /** Mirrors Rust `ViewingKey::encrypt_ring_deposit`. This key is the ephemeral one. The ring deposit label keeps the ciphertext closed under the transfer label. */
    encryptRingDeposit(recipientPublicKey: X25519PublicKey, plaintext: Uint8Array, salt: Salt): Uint8Array;
    decryptRingDeposit(ciphertext: Uint8Array, txViewingPublicKey: X25519PublicKey, salt: Salt): Uint8Array;
    decryptSlotEphemeral(recipientPublicKey: X25519PublicKey, ciphertext: Uint8Array, salt: Salt, slotIndex: number): Uint8Array;
    destroy(): void;
}
