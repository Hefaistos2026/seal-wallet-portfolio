import { ed25519 } from "@noble/curves/ed25519.js";
import { getAddressEncoder } from "@solana/kit";
import { equalBytes } from "../../interface/bytes.js";
import { checkedBytes } from "../../keypair/bytes.js";
import { checkedDerivationSeed, ed25519DerivationMessage, roleExpansion, } from "../../keypair/derivation.js";
import { mergeDummyNullifier, mergeOutputBlinding, mergeOutputKey, mergePrivateTxBlinding, } from "../../keypair/merge/index.js";
import { NullifierKey } from "../../keypair/nullifier-key.js";
import { ShieldedPublicKey } from "../../keypair/public-key.js";
import { X25519PublicKey } from "../../keypair/x25519.js";
import { ShieldedAddress } from "../../keypair/shielded.js";
import { ViewingKey } from "../../keypair/viewing-key.js";
import { TransactionError } from "../error.js";
const addressEncoder = getAddressEncoder();
/**
 * In-process keys. The counterpart of the enclave-backed implementation: the
 * same interface answered from a `ViewingKey` and a `NullifierKey` held here.
 */
export class LocalShieldedKeys {
    #address;
    /** Current first, retired after; `viewingPublicKeys` reports them in this order. */
    #viewing;
    #nullifier;
    constructor(address, viewing, nullifier) {
        this.#address = address;
        this.#viewing = viewing;
        this.#nullifier = nullifier;
    }
    /** Copies the keypair's roles; the keypair stays the caller's. */
    static fromKeypair(keypair) {
        return new LocalShieldedKeys(keypair.shieldedAddress(), [keypair.viewingKey()], keypair.nullifierKey());
    }
    /**
     * Copies every key; the caller's objects stay the caller's. `viewingKeys`
     * lists the current key first and any retired keys after it, so outputs sent
     * before a rotation still open.
     */
    static fromKeys(input) {
        const viewing = [];
        let nullifier;
        try {
            for (const key of input.viewingKeys)
                viewing.push(key.clone());
            nullifier = input.nullifierKey.clone();
        }
        catch (cause) {
            for (const key of viewing)
                key.destroy();
            throw cause;
        }
        const keys = new LocalShieldedKeys(input.address, viewing, nullifier);
        keys.#checkIdentity();
        return keys;
    }
    /**
     * The roles behind a Solana wallet: `derivationSeed` is that wallet's
     * Ed25519 signature over `ed25519DerivationMessage(publicKey)`, verified
     * here so a seed that is the right width but not that signature fails
     * before it derives anything.
     */
    static fromDerivationSeed(input) {
        const publicKey = checkedBytes(new Uint8Array(addressEncoder.encode(input.solanaPublicKey)), 32, "Ed25519 public key");
        const seed = checkedDerivationSeed(input.derivationSeed, "ed25519");
        try {
            if (!ed25519.verify(seed, ed25519DerivationMessage(publicKey), publicKey, { zip215: false })) {
                throw new TransactionError("TRANSACTION_INVALID_DERIVATION_SEED");
            }
            return roleExpansion(seed, "ed25519", (roles) => {
                const viewing = ViewingKey.fromBytes(roles.viewingSecret);
                const nullifier = NullifierKey.fromSecret(roles.nullifierSecret);
                try {
                    const address = ShieldedAddress.fromPublicKeys(ShieldedPublicKey.fromEd25519(publicKey), nullifier.publicKey(), viewing.publicKey());
                    return new LocalShieldedKeys(address, [viewing], nullifier);
                }
                catch (cause) {
                    viewing.destroy();
                    nullifier.destroy();
                    throw cause;
                }
            });
        }
        finally {
            seed.fill(0);
        }
    }
    address() {
        return this.#address;
    }
    viewingPublicKeys() {
        return this.#viewing.map((key) => key.publicKey());
    }
    async decrypt(requests) {
        return requests.map((request) => this.decryptOne(request));
    }
    async derive(requests) {
        return requests.map((request) => this.deriveOne(request));
    }
    /** A request this holder cannot answer rejects the whole batch; no key is created for the rest. */
    async transactionKeys(requests) {
        const keys = [];
        try {
            for (const request of requests)
                keys.push(this.transactionKey(request));
        }
        catch (cause) {
            for (const key of keys)
                key.destroy();
            throw cause;
        }
        return keys;
    }
    /** Synchronous forms, for callers that hold the keys in-process. */
    decryptOne(request) {
        checkDecryptRequest(request);
        const viewing = this.#viewingKey(request.viewingPublicKey);
        return request.label === "ringDeposit"
            ? viewing.decryptRingDeposit(request.ciphertext, request.txViewingPublicKey, request.salt)
            : viewing.decryptUtxo(request.ciphertext, request.txViewingPublicKey, request.salt, request.slotIndex);
    }
    deriveOne(request) {
        switch (request.kind) {
            case "nullifier":
                return this.#nullifier.nullifier(request.utxoHash, request.blinding);
            case "mergeDummyNullifier":
                checkSlotIndex(request.slotIndex, 0xff);
                return mergeDummyNullifier(this.#nullifier, request.firstNullifier, request.slotIndex);
            case "mergeOutputBlinding":
                return mergeOutputBlinding(this.#nullifier, request.firstNullifier);
            case "mergePrivateTxBlinding":
                return mergePrivateTxBlinding(this.#nullifier, request.firstNullifier);
            case "mergeOutputKey":
                return mergeOutputKey(this.#nullifier, request.firstNullifier);
        }
    }
    transactionKey(request) {
        return this.#viewingKey(request.viewingPublicKey).transactionViewingKey(request.firstNullifier);
    }
    /**
     * Lends a copy of the nullifier key for the duration of `use`: the one
     * place the secret itself, not a derivation, is needed is the proof witness.
     * The copy is destroyed when `use` settles, so it must not be retained.
     */
    withNullifierKey(use) {
        const key = this.#nullifier.clone();
        try {
            return use(key);
        }
        finally {
            key.destroy();
        }
    }
    destroy() {
        for (const key of this.#viewing)
            key.destroy();
        this.#nullifier.destroy();
    }
    #viewingKey(publicKey) {
        if (!(publicKey instanceof X25519PublicKey)) {
            throw new TransactionError("TRANSACTION_DESERIALIZE", { field: "viewingPublicKey" });
        }
        const wanted = publicKey.toBytes();
        const key = this.#viewing.find((candidate) => equalBytes(candidate.publicKey().toBytes(), wanted));
        if (key === undefined)
            throw new TransactionError("TRANSACTION_MISSING_CURRENT_VIEWING_KEY");
        return key;
    }
    #checkIdentity() {
        const current = this.#viewing[0];
        if (current === undefined ||
            !equalBytes(current.publicKey().toBytes(), this.#address.viewingPublicKey.toBytes()) ||
            !equalBytes(this.#nullifier.publicKey(), this.#address.nullifierPublicKey)) {
            this.destroy();
            throw new TransactionError("TRANSACTION_KEYS_IDENTITY_MISMATCH");
        }
    }
}
/**
 * Checks `keys` describes `identity` before anything is decrypted with it: a
 * key set for another wallet would decode nothing and silently report an
 * empty sync.
 */
export function checkKeysIdentity(keys, identity) {
    const address = keys.address();
    if (!equalBytes(address.signingPublicKey.toBytes(), identity.signingPublicKey.toBytes()) ||
        !equalBytes(address.nullifierPublicKey, identity.nullifierPublicKey) ||
        !equalBytes(address.viewingPublicKey.toBytes(), identity.viewingPublicKey.toBytes())) {
        throw new TransactionError("TRANSACTION_KEYS_IDENTITY_MISMATCH");
    }
}
/**
 * The viewing public keys held, checked to lead with `identity`'s: sync opens
 * under each of them, and a set without the current key would open nothing
 * addressed to this wallet and report an empty sync.
 */
export function checkViewingPublicKeys(keys, identity) {
    const held = keys.viewingPublicKeys();
    if (!held.every((key) => key instanceof X25519PublicKey)) {
        throw new TransactionError("TRANSACTION_DESERIALIZE", { field: "viewingPublicKeys" });
    }
    const current = held[0];
    if (current === undefined ||
        !equalBytes(current.toBytes(), identity.viewingPublicKey.toBytes())) {
        throw new TransactionError("TRANSACTION_MISSING_CURRENT_VIEWING_KEY");
    }
    return held;
}
function checkDecryptRequest(request) {
    if (!(request.txViewingPublicKey instanceof X25519PublicKey)) {
        throw new TransactionError("TRANSACTION_DESERIALIZE", { field: "txViewingPublicKey" });
    }
    checkedBytes(request.salt, 16, "salt");
    checkSlotIndex(request.slotIndex, request.label === "ringDeposit" ? 0 : 0xffff_ffff);
}
function checkSlotIndex(slotIndex, max) {
    if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex > max) {
        throw new TransactionError("TRANSACTION_INVALID_POSITION", { position: slotIndex });
    }
}
