import { expand } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { checkedBytes, copyBytes, randomBytes } from "./bytes.js";
import { ENC_INFO_RING_DEPOSIT, INFO_PAIR_HINT_PREFIX, INFO_RECIPIENT_REQUEST_VIEW_TAG_PREFIX, INFO_RECIPIENT_VIEW_TAG_SECRET, INFO_SENDER_VIEW_TAG_PREFIX, INFO_SENDER_VIEW_TAG_SECRET, INFO_TX_VIEWING_X25519, clampViewingSecret, counterViewTag, hkdfExpand, pairDomain, roleExpansion, viewRoot, x25519Ecdh, } from "./derivation.js";
import { applyTransferCipher } from "./encryption.js";
import { KeypairError } from "./error.js";
import {} from "./public-key.js";
import { X25519PublicKey, X25519Keypair } from "./x25519.js";
const encoder = new TextEncoder();
function checkSlotIndex(value) {
    if (!Number.isInteger(value) || value < 0 || value > 0xffff_ffff) {
        throw new KeypairError("KEYPAIR_INVALID_LENGTH", {
            name: "slotIndex",
            minimum: 0,
            maximum: 0xffff_ffff,
        });
    }
    return value;
}
function checkCounter(value, name) {
    if (typeof value !== "bigint" || BigInt.asUintN(64, value) !== value) {
        throw new KeypairError("KEYPAIR_INVALID_LENGTH", {
            name,
            minimum: "0",
            maximum: "2^64-1",
        });
    }
    return value;
}
/** Mirrors Rust `SharedViewTags`. */
export class SharedViewTags {
    #domain;
    #destroyed = false;
    /** @internal Takes ownership of `domain`. */
    constructor(domain) {
        this.#domain = checkedBytes(domain, 32, "pair domain");
        domain.fill(0);
    }
    /** `recipient_shared_view_tag` of transfer `i`. */
    tag(i) {
        const checked = checkCounter(i, "i");
        if (this.#destroyed) {
            throw new KeypairError("KEYPAIR_INVALID_SECRET_KEY", { reason: "destroyed" });
        }
        return counterViewTag(this.#domain, INFO_PAIR_HINT_PREFIX, checked);
    }
    destroy() {
        this.#domain.fill(0);
        this.#destroyed = true;
    }
}
export class ViewingKey {
    #secret;
    #viewRoot;
    #destroyed = false;
    constructor(secret) {
        this.#secret = secret;
    }
    static generate() {
        const secret = randomBytes(32);
        try {
            return ViewingKey.fromBytes(secret);
        }
        finally {
            secret.fill(0);
        }
    }
    static fromBytes(bytes) {
        return new ViewingKey(clampViewingSecret(bytes));
    }
    /**
     * The viewing key of the wallet whose ed25519 `derivationSeed` is the
     * signature over `ed25519DerivationMessage(publicKey)`. Same key as
     * `LocalShieldedKeys.fromDerivationSeed` holds, without the nullifier key,
     * so nothing here hashes.
     */
    static fromDerivationSeed(derivationSeed) {
        return roleExpansion(derivationSeed, "ed25519", (roles) => ViewingKey.fromBytes(roles.viewingSecret));
    }
    publicKey() {
        this.#assertUsable();
        const secret = X25519Keypair.fromBytes(this.#secret);
        try {
            return secret.publicKey();
        }
        finally {
            secret.destroy();
        }
    }
    /** An independent copy of the key; destroying either leaves the other usable. */
    clone() {
        this.#assertUsable();
        return new ViewingKey(copyBytes(this.#secret));
    }
    secretBytes() {
        this.#assertUsable();
        return copyBytes(this.#secret);
    }
    ecdh(counterparty) {
        this.#assertUsable();
        const shared = x25519Ecdh(this.#secret, counterparty);
        try {
            return copyBytes(shared);
        }
        finally {
            shared.fill(0);
        }
    }
    recipientBootstrapViewTag() {
        return this.publicKey().u();
    }
    /** Mirrors Rust `get_sender_view_tag`. */
    senderViewTag(txCount) {
        return this.#counterTag(INFO_SENDER_VIEW_TAG_SECRET, INFO_SENDER_VIEW_TAG_PREFIX, txCount, "txCount");
    }
    /** Mirrors Rust `get_recipient_request_view_tag`. */
    recipientRequestViewTag(requestCount) {
        return this.#counterTag(INFO_RECIPIENT_VIEW_TAG_SECRET, INFO_RECIPIENT_REQUEST_VIEW_TAG_PREFIX, requestCount, "requestCount");
    }
    /** Mirrors Rust `send_shared_view_tags`. */
    sendSharedViewTags(recipient) {
        return this.#sharedViewTags(recipient, recipient);
    }
    /** Mirrors Rust `recipient_shared_view_tags`. */
    recipientSharedViewTags(sender) {
        return this.#sharedViewTags(sender, this.publicKey());
    }
    transactionViewingKey(firstNullifier) {
        this.#assertUsable();
        const nullifier = checkedBytes(firstNullifier, 32, "first nullifier");
        const txViewingSecret = this.#viewSecret(INFO_TX_VIEWING_X25519);
        let salted;
        try {
            salted = hkdfExpand(nullifier, txViewingSecret, encoder.encode(INFO_TX_VIEWING_X25519), 32);
            return ViewingKey.fromBytes(salted);
        }
        finally {
            txViewingSecret.fill(0);
            salted?.fill(0);
        }
    }
    encryptSlot(recipientPublicKey, plaintext, salt, slotIndex) {
        this.#assertUsable();
        return applyTransferCipher(this.#secret, recipientPublicKey, this.publicKey(), recipientPublicKey, plaintext, checkedBytes(salt, 16, "salt"), checkSlotIndex(slotIndex));
    }
    decryptUtxo(ciphertext, txViewingPublicKey, salt, slotIndex) {
        this.#assertUsable();
        return applyTransferCipher(this.#secret, txViewingPublicKey, txViewingPublicKey, this.publicKey(), ciphertext, checkedBytes(salt, 16, "salt"), checkSlotIndex(slotIndex));
    }
    /** Mirrors Rust `ViewingKey::encrypt_ring_deposit`. This key is the ephemeral one. The ring deposit label keeps the ciphertext closed under the transfer label. */
    encryptRingDeposit(recipientPublicKey, plaintext, salt) {
        this.#assertUsable();
        return applyTransferCipher(this.#secret, recipientPublicKey, this.publicKey(), recipientPublicKey, plaintext, checkedBytes(salt, 16, "salt"), 0, ENC_INFO_RING_DEPOSIT);
    }
    decryptRingDeposit(ciphertext, txViewingPublicKey, salt) {
        this.#assertUsable();
        return applyTransferCipher(this.#secret, txViewingPublicKey, txViewingPublicKey, this.publicKey(), ciphertext, checkedBytes(salt, 16, "salt"), 0, ENC_INFO_RING_DEPOSIT);
    }
    decryptSlotEphemeral(recipientPublicKey, ciphertext, salt, slotIndex) {
        return this.encryptSlot(recipientPublicKey, ciphertext, salt, slotIndex);
    }
    destroy() {
        this.#secret.fill(0);
        this.#viewRoot?.fill(0);
        this.#destroyed = true;
    }
    // Cache the role root on first use. Encryption does not need this root.
    #viewSecret(info) {
        this.#assertUsable();
        this.#viewRoot ??= viewRoot(this.#secret);
        try {
            return expand(sha256, this.#viewRoot, encoder.encode(info), 32);
        }
        catch (error) {
            throw new KeypairError("KEYPAIR_HKDF", { name: info }, error);
        }
    }
    #counterTag(secretInfo, prefix, counter, name) {
        const checked = checkCounter(counter, name);
        const secret = this.#viewSecret(secretInfo);
        try {
            return counterViewTag(secret, prefix, checked);
        }
        finally {
            secret.fill(0);
        }
    }
    #sharedViewTags(counterparty, rPubkey) {
        this.#assertUsable();
        const shared = x25519Ecdh(this.#secret, counterparty);
        try {
            return new SharedViewTags(pairDomain(shared, rPubkey));
        }
        finally {
            shared.fill(0);
        }
    }
    #assertUsable() {
        if (this.#destroyed) {
            throw new KeypairError("KEYPAIR_INVALID_SECRET_KEY", { reason: "destroyed" });
        }
    }
}
