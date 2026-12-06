import type { Address } from "@solana/kit";
import { type Bytes32, type Bytes64 } from "../keypair/bytes.js";
import { NullifierKey } from "../keypair/nullifier-key.js";
import { ShieldedPublicKey, type ViewTag } from "../keypair/public-key.js";
import { CompressedShieldedAddress, ShieldedAddress, type ShieldedKeypairLike, type ViewingKeyLike } from "../keypair/shielded.js";
import { ViewingKey, type Salt } from "../keypair/viewing-key.js";
import type { X25519PublicKey } from "../keypair/x25519.js";
/**
 * A PDA signing identity with supplied privacy roles and no signing secret.
 *
 * @experimental
 */
export declare class ShieldedPda implements ShieldedKeypairLike, ViewingKeyLike {
    #private;
    private constructor();
    /**
     * Takes ownership of both supplied role keys, including on failure.
     * Destroy the PDA when finished; pass clones to retain the original keys.
     */
    static withViewingKey(pda: Address | Bytes32, nullifierKey: NullifierKey, viewingKey: ViewingKey): ShieldedPda;
    signingPublicKey(): ShieldedPublicKey;
    curve(): "pda";
    viewingPublicKey(): X25519PublicKey;
    viewingKey(): ViewingKey;
    nullifierPublicKey(): Bytes32;
    nullifierKey(): NullifierKey;
    shieldedAddress(): ShieldedAddress;
    ownerHash(): Bytes32;
    compressedAddress(): CompressedShieldedAddress;
    sign(_message: Uint8Array): Bytes64;
    nullifier(utxoHash: Bytes32, blinding: Bytes32): Bytes32;
    publicKey(): X25519PublicKey;
    ecdh(counterparty: X25519PublicKey): Bytes32;
    recipientBootstrapViewTag(): ViewTag;
    transactionViewingKey(firstNullifier: Bytes32): ViewingKey;
    encryptSlot(recipient: X25519PublicKey, plaintext: Uint8Array, salt: Salt, slotIndex: number): Uint8Array;
    decryptUtxo(ciphertext: Uint8Array, txViewingPublicKey: X25519PublicKey, salt: Salt, slotIndex: number): Uint8Array;
    decryptSlotEphemeral(recipient: X25519PublicKey, ciphertext: Uint8Array, salt: Salt, slotIndex: number): Uint8Array;
    decryptRingDeposit(ciphertext: Uint8Array, txViewingPublicKey: X25519PublicKey, salt: Salt): Uint8Array;
    destroy(): void;
}
