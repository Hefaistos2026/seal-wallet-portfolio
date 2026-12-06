import { getAddressDecoder, } from "@solana/kit";
import { hashBytes } from "../hasher/index.js";
import { checkedBytes, copyBytes, } from "./bytes.js";
import { X25519_PUBLIC_KEY_LENGTH } from "./constants.js";
import { roleExpansion } from "./derivation.js";
import { KeypairError } from "./error.js";
import { ownerHash } from "./hash.js";
import { NullifierKey } from "./nullifier-key.js";
import { poseidon } from "./poseidon.js";
import { ShieldedPublicKey } from "./public-key.js";
import { SigningKey } from "./signing-key.js";
import { ViewingKey } from "./viewing-key.js";
import { X25519PublicKey } from "./x25519.js";
import { concatBytes } from "../interface/bytes.js";
const addressDecoder = getAddressDecoder();
const SIGNING_LENGTH = 34;
const NULLIFIER_LENGTH = 32;
/** Mirrors Rust `SHIELDED_ADDRESS_LEN`. */
export const SHIELDED_ADDRESS_LENGTH = SIGNING_LENGTH + NULLIFIER_LENGTH + X25519_PUBLIC_KEY_LENGTH;
export class ShieldedAddress {
    signingPublicKey;
    viewingPublicKey;
    #nullifierPublicKey;
    constructor(signingPublicKey, nullifierPublicKey, viewingPublicKey) {
        this.signingPublicKey = signingPublicKey;
        this.#nullifierPublicKey = nullifierPublicKey;
        this.viewingPublicKey = viewingPublicKey;
        Object.freeze(this);
    }
    static fromPublicKeys(signingPublicKey, nullifierPublicKey, viewingPublicKey) {
        return new ShieldedAddress(ShieldedPublicKey.fromBytes(signingPublicKey.toBytes()), checkedBytes(nullifierPublicKey, 32, "nullifier public key"), X25519PublicKey.fromBytes(viewingPublicKey.toBytes()));
    }
    /** Mirrors Rust `ShieldedAddress::for_pda`. */
    static forPda(keys) {
        return ShieldedAddress.fromPublicKeys(ShieldedPublicKey.fromPda(keys.pda), keys.nullifierPublicKey, keys.viewingPublicKey);
    }
    get nullifierPublicKey() {
        return copyBytes(this.#nullifierPublicKey);
    }
    ownerHash() {
        return ownerHash(this.signingPublicKey.ownerProofInputHash(), this.#nullifierPublicKey);
    }
    solanaAddress() {
        const key = this.signingPublicKey;
        const bytes = key.signatureType() === "pda" ? key.pda() : key.ed25519();
        return addressDecoder.decode(bytes);
    }
    confidentialViewTag() {
        return this.signingPublicKey.confidentialViewTag();
    }
    /** Mirrors Rust `to_bytes`, `signing || nullifier || viewing`. */
    toBytes() {
        const bytes = new Uint8Array(SHIELDED_ADDRESS_LENGTH);
        bytes.set(this.signingPublicKey.toBytes(), 0);
        bytes.set(this.#nullifierPublicKey, SIGNING_LENGTH);
        bytes.set(this.viewingPublicKey.toBytes(), SIGNING_LENGTH + NULLIFIER_LENGTH);
        return bytes;
    }
    static fromBytes(bytes) {
        const checked = checkedBytes(bytes, SHIELDED_ADDRESS_LENGTH, "shielded address");
        return ShieldedAddress.fromPublicKeys(ShieldedPublicKey.fromBytes(checked.slice(0, SIGNING_LENGTH)), checked.slice(SIGNING_LENGTH, SIGNING_LENGTH + NULLIFIER_LENGTH), X25519PublicKey.fromBytes(checked.slice(SIGNING_LENGTH + NULLIFIER_LENGTH)));
    }
}
/**
 * Mirrors Rust's `CompressedShieldedAddress`: the owner hash plus the viewing
 * key, with the same Poseidon compression the circuit applies. `bytes` is the
 * 65-byte wire form (`owner_hash || viewing_pk`).
 */
export class CompressedShieldedAddress {
    ownerHash;
    viewingPublicKey;
    constructor(ownerHash, viewingPublicKey) {
        this.ownerHash = ownerHash;
        this.viewingPublicKey = viewingPublicKey;
        Object.freeze(this);
    }
    static fromParts(ownerHash, viewingPublicKey) {
        return new CompressedShieldedAddress(checkedBytes(ownerHash, 32, "owner hash"), X25519PublicKey.fromBytes(viewingPublicKey.toBytes()));
    }
    static fromAddress(address) {
        return CompressedShieldedAddress.fromParts(address.ownerHash(), address.viewingPublicKey);
    }
    get bytes() {
        return concatBytes(this.ownerHash, this.viewingPublicKey.toBytes());
    }
    hash() {
        return poseidon([this.ownerHash, hashBytes(this.viewingPublicKey.toBytes())]);
    }
}
export class ShieldedKeypair {
    #signing;
    #nullifier;
    #viewing;
    constructor(signing, nullifier, viewing) {
        this.#signing = signing;
        this.#nullifier = nullifier;
        this.#viewing = viewing;
    }
    /**
     * Generates an Ed25519 signing identity by default, the rail supported by
     * the lean SDK's registration and ordinary transaction builders. Both role
     * keys expand from the signing key's derivation seed, like Rust's
     * `new_ed25519`.
     */
    static generate(type = "ed25519") {
        return ShieldedKeypair.fromKeypair(SigningKey.generate(type));
    }
    /** Mirrors Rust's `ShieldedKeypair::from_keypair`. */
    static fromKeypair(signing) {
        return ShieldedKeypair.#roleExpansion(signing, (roles) => {
            const viewing = ViewingKey.fromBytes(roles.viewingSecret);
            return new ShieldedKeypair(signing, NullifierKey.fromSecret(roles.nullifierSecret), viewing);
        });
    }
    /**
     * Mirrors Rust's `ShieldedKeypair::with_viewing_key`: same derivation as
     * `fromKeypair` with a shared viewing key in place of the derived one; the
     * nullifier key is still derived from the signing key, so no argument can
     * detach it.
     */
    static withViewingKey(signing, viewing) {
        return ShieldedKeypair.#roleExpansion(signing, (roles) => new ShieldedKeypair(signing, NullifierKey.fromSecret(roles.nullifierSecret), viewing));
    }
    static #roleExpansion(signing, use) {
        const seed = signing.derivationSeed();
        try {
            return roleExpansion(seed, "ed25519", use);
        }
        finally {
            seed.fill(0);
        }
    }
    signingPublicKey() {
        return this.#signing.publicKey();
    }
    viewingPublicKey() {
        return this.#viewing.publicKey();
    }
    viewingKey() {
        return this.#viewing.clone();
    }
    nullifierKey() {
        return this.#nullifier.clone();
    }
    curve() {
        return this.#signing.signatureType();
    }
    nullifierPublicKey() {
        return this.#nullifier.publicKey();
    }
    shieldedAddress() {
        return ShieldedAddress.fromPublicKeys(this.signingPublicKey(), this.#nullifier.publicKey(), this.viewingPublicKey());
    }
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
    toSolanaSigner() {
        if (!this.#signing.isEd25519()) {
            throw new KeypairError("KEYPAIR_NOT_ED25519");
        }
        const address = addressDecoder.decode(this.signingPublicKey().ed25519());
        const signing = this.#signing;
        return Object.freeze({
            address,
            signTransactions: (transactions) => Promise.resolve(transactions.map((transaction) => {
                // Both sides are 64-byte brands over the same bytes, and Kit's
                // message bytes are a readonly view of a plain Uint8Array.
                const signature = signing.sign(new Uint8Array(transaction.messageBytes));
                return Object.freeze({ [address]: signature });
            })),
        });
    }
    ownerHash() {
        return ownerHash(this.signingPublicKey().ownerProofInputHash(), this.#nullifier.publicKey());
    }
    compressedAddress() {
        return CompressedShieldedAddress.fromParts(this.ownerHash(), this.viewingPublicKey());
    }
    // --- ViewingKeyLike: forwards to the inner viewing key, so a full keypair
    // stands in wherever a viewing-key backend is required (Rust does the same
    // with its `ViewingKeyTrait for ShieldedKeypair` impl).
    /**
     * The viewing public key, matching `ViewingKeyTrait::pubkey` for Rust's
     * `ShieldedKeypair`. Prefer {@link ShieldedKeypair.viewingPublicKey} when the
     * call site is not going through {@link ViewingKeyLike}.
     */
    publicKey() {
        return this.viewingPublicKey();
    }
    ecdh(counterparty) {
        return this.#viewing.ecdh(counterparty);
    }
    recipientBootstrapViewTag() {
        return this.#viewing.recipientBootstrapViewTag();
    }
    transactionViewingKey(firstNullifier) {
        return this.#viewing.transactionViewingKey(firstNullifier);
    }
    encryptSlot(recipientPublicKey, plaintext, salt, slotIndex) {
        return this.#viewing.encryptSlot(recipientPublicKey, plaintext, salt, slotIndex);
    }
    decryptUtxo(ciphertext, txViewingPublicKey, salt, slotIndex) {
        return this.#viewing.decryptUtxo(ciphertext, txViewingPublicKey, salt, slotIndex);
    }
    decryptSlotEphemeral(recipientPublicKey, ciphertext, salt, slotIndex) {
        return this.#viewing.decryptSlotEphemeral(recipientPublicKey, ciphertext, salt, slotIndex);
    }
    decryptRingDeposit(ciphertext, txViewingPublicKey, salt) {
        return this.#viewing.decryptRingDeposit(ciphertext, txViewingPublicKey, salt);
    }
    sign(message) {
        return this.#signing.sign(message);
    }
    nullifier(utxoHash, blinding) {
        return this.#nullifier.nullifier(utxoHash, blinding);
    }
    destroy() {
        this.#signing.destroy();
        this.#nullifier.destroy();
        this.#viewing.destroy();
    }
}
