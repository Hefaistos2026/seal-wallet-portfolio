import { type Address, type TransactionPartialSigner } from "@solana/kit";
import { type Bytes32, type Bytes64 } from "./bytes.js";
import { NullifierKey } from "./nullifier-key.js";
import { ShieldedPublicKey, type SignatureType, type ViewTag } from "./public-key.js";
import { SigningKey } from "./signing-key.js";
import { type Salt, ViewingKey } from "./viewing-key.js";
import { X25519PublicKey } from "./x25519.js";
/** Mirrors Rust `SHIELDED_ADDRESS_LEN`. */
export declare const SHIELDED_ADDRESS_LENGTH: number;
export declare class ShieldedAddress {
    #private;
    readonly signingPublicKey: ShieldedPublicKey;
    readonly viewingPublicKey: X25519PublicKey;
    private constructor();
    static fromPublicKeys(signingPublicKey: ShieldedPublicKey, nullifierPublicKey: Bytes32, viewingPublicKey: X25519PublicKey): ShieldedAddress;
    /** Mirrors Rust `ShieldedAddress::for_pda`. */
    static forPda(keys: Readonly<{
        pda: Bytes32 | Address;
        nullifierPublicKey: Bytes32;
        viewingPublicKey: X25519PublicKey;
    }>): ShieldedAddress;
    get nullifierPublicKey(): Bytes32;
    ownerHash(): Bytes32;
    solanaAddress(): Address;
    confidentialViewTag(): ViewTag;
    /** Mirrors Rust `to_bytes`, `signing || nullifier || viewing`. */
    toBytes(): Uint8Array;
    static fromBytes(bytes: Uint8Array): ShieldedAddress;
}
/**
 * Mirrors Rust's `CompressedShieldedAddress`: the owner hash plus the viewing
 * key, with the same Poseidon compression the circuit applies. `bytes` is the
 * 65-byte wire form (`owner_hash || viewing_pk`).
 */
export declare class CompressedShieldedAddress {
    readonly ownerHash: Bytes32;
    readonly viewingPublicKey: X25519PublicKey;
    private constructor();
    static fromParts(ownerHash: Bytes32, viewingPublicKey: X25519PublicKey): CompressedShieldedAddress;
    static fromAddress(address: ShieldedAddress): CompressedShieldedAddress;
    get bytes(): Uint8Array;
    hash(): Bytes32;
}
/**
 * The `ShieldedKeypairTrait` surface: signing identity, address derivation,
 * spend signing, and nullifier derivation. Every operation may be asynchronous
 * so an HSM- or wallet-backed implementer can satisfy it. View-tag derivation
 * and UTXO encryption live on {@link ViewingKeyLike}; a backend exposes both.
 *
 * An implementer must hold nullifier-key material. A custodian that exposes a
 * signing operation alone is not a supported configuration.
 */
export interface ShieldedKeypairLike {
    signingPublicKey(): ShieldedPublicKey | Promise<ShieldedPublicKey>;
    viewingPublicKey(): X25519PublicKey | Promise<X25519PublicKey>;
    /** The rail this keypair signs on, which selects the transfer circuit. */
    curve(): SignatureType | Promise<SignatureType>;
    shieldedAddress(): ShieldedAddress | Promise<ShieldedAddress>;
    ownerHash(): Bytes32 | Promise<Bytes32>;
    compressedAddress(): CompressedShieldedAddress | Promise<CompressedShieldedAddress>;
    sign(message: Uint8Array): Bytes64 | Promise<Bytes64>;
    nullifier(utxoHash: Bytes32, blinding: Bytes32): Bytes32 | Promise<Bytes32>;
    /** The nullifier public key, so a caller can build inputs without the secret. */
    nullifierPublicKey(): Bytes32 | Promise<Bytes32>;
    /** An owned copy for proof completion; the recipient must destroy it. */
    nullifierKey(): NullifierKey | Promise<NullifierKey>;
}
/**
 * The `ViewingKeyTrait` surface. Constructors and `secretBytes` are excluded on
 * purpose: a backend keeps the secret and exposes only operations over it.
 *
 * An implementer must hold viewing-key material in memory. Every operation
 * returns synchronously, as Rust's `ViewingKeyTrait` does: a backend answering
 * viewing-key operations over a wire is not a supported deployment.
 */
export interface ViewingKeyLike {
    publicKey(): X25519PublicKey;
    ecdh(counterparty: X25519PublicKey): Bytes32;
    recipientBootstrapViewTag(): ViewTag;
    transactionViewingKey(firstNullifier: Bytes32): ViewingKey;
    encryptSlot(recipientPublicKey: X25519PublicKey, plaintext: Uint8Array, salt: Salt, slotIndex: number): Uint8Array;
    decryptUtxo(ciphertext: Uint8Array, txViewingPublicKey: X25519PublicKey, salt: Salt, slotIndex: number): Uint8Array;
    decryptSlotEphemeral(recipientPublicKey: X25519PublicKey, ciphertext: Uint8Array, salt: Salt, slotIndex: number): Uint8Array;
    decryptRingDeposit(ciphertext: Uint8Array, txViewingPublicKey: X25519PublicKey, salt: Salt): Uint8Array;
}
export declare class ShieldedKeypair implements ShieldedKeypairLike, ViewingKeyLike {
    #private;
    private constructor();
    /**
     * Generates an Ed25519 signing identity by default, the rail supported by
     * the lean SDK's registration and ordinary transaction builders. Both role
     * keys expand from the signing key's derivation seed, like Rust's
     * `new_ed25519`.
     */
    static generate(type?: SignatureType): ShieldedKeypair;
    /** Mirrors Rust's `ShieldedKeypair::from_keypair`. */
    static fromKeypair(signing: SigningKey): ShieldedKeypair;
    /**
     * Mirrors Rust's `ShieldedKeypair::with_viewing_key`: same derivation as
     * `fromKeypair` with a shared viewing key in place of the derived one; the
     * nullifier key is still derived from the signing key, so no argument can
     * detach it.
     */
    static withViewingKey(signing: SigningKey, viewing: ViewingKey): ShieldedKeypair;
    signingPublicKey(): ShieldedPublicKey;
    viewingPublicKey(): X25519PublicKey;
    viewingKey(): ViewingKey;
    nullifierKey(): NullifierKey;
    curve(): SignatureType;
    nullifierPublicKey(): Bytes32;
    shieldedAddress(): ShieldedAddress;
    /**
     * The Solana signer for this identity, so one seed pays fees and owns the
     * private balance. Mirrors Rust's `to_solana_keypair`.
     *
     * Kit builds its own signers through WebCrypto and can only do so
     * asynchronously. This one signs with the same Ed25519 the shielded keys
     * already use, which keeps construction synchronous, and `signTransactions` still
     * returns a promise because Kit's interface demands one.
     *
     * The signing key supplies the Solana identity and authorizes transactions.
     */
    toSolanaSigner(): TransactionPartialSigner;
    ownerHash(): Bytes32;
    compressedAddress(): CompressedShieldedAddress;
    /**
     * The viewing public key, matching `ViewingKeyTrait::pubkey` for Rust's
     * `ShieldedKeypair`. Prefer {@link ShieldedKeypair.viewingPublicKey} when the
     * call site is not going through {@link ViewingKeyLike}.
     */
    publicKey(): X25519PublicKey;
    ecdh(counterparty: X25519PublicKey): Bytes32;
    recipientBootstrapViewTag(): ViewTag;
    transactionViewingKey(firstNullifier: Bytes32): ViewingKey;
    encryptSlot(recipientPublicKey: X25519PublicKey, plaintext: Uint8Array, salt: Salt, slotIndex: number): Uint8Array;
    decryptUtxo(ciphertext: Uint8Array, txViewingPublicKey: X25519PublicKey, salt: Salt, slotIndex: number): Uint8Array;
    decryptSlotEphemeral(recipientPublicKey: X25519PublicKey, ciphertext: Uint8Array, salt: Salt, slotIndex: number): Uint8Array;
    decryptRingDeposit(ciphertext: Uint8Array, txViewingPublicKey: X25519PublicKey, salt: Salt): Uint8Array;
    sign(message: Uint8Array): Bytes64;
    nullifier(utxoHash: Bytes32, blinding: Bytes32): Bytes32;
    destroy(): void;
}
