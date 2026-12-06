import { bytes32 } from "../keypair/bytes.js";
import { KeypairError } from "../keypair/error.js";
import { ownerHash } from "../keypair/hash.js";
import { NullifierKey } from "../keypair/nullifier-key.js";
import { ShieldedPublicKey } from "../keypair/public-key.js";
import { CompressedShieldedAddress, ShieldedAddress, } from "../keypair/shielded.js";
import { ViewingKey } from "../keypair/viewing-key.js";
/**
 * A PDA signing identity with supplied privacy roles and no signing secret.
 *
 * @experimental
 */
export class ShieldedPda {
    #signing;
    #nullifier;
    #viewing;
    constructor(signing, nullifier, viewing) {
        this.#signing = signing;
        this.#nullifier = nullifier;
        this.#viewing = viewing;
    }
    /**
     * Takes ownership of both supplied role keys, including on failure.
     * Destroy the PDA when finished; pass clones to retain the original keys.
     */
    static withViewingKey(pda, nullifierKey, viewingKey) {
        if (!(nullifierKey instanceof NullifierKey) || !(viewingKey instanceof ViewingKey)) {
            if (nullifierKey instanceof NullifierKey)
                nullifierKey.destroy();
            if (viewingKey instanceof ViewingKey)
                viewingKey.destroy();
            throw new KeypairError("KEYPAIR_INVALID_SECRET_KEY");
        }
        try {
            const signing = ShieldedPublicKey.fromPda(pda);
            nullifierKey.publicKey();
            viewingKey.publicKey();
            return new ShieldedPda(signing, nullifierKey, viewingKey);
        }
        catch (cause) {
            nullifierKey.destroy();
            viewingKey.destroy();
            throw cause;
        }
    }
    signingPublicKey() {
        return ShieldedPublicKey.fromBytes(this.#signing.toBytes());
    }
    curve() {
        return "pda";
    }
    viewingPublicKey() {
        return this.#viewing.publicKey();
    }
    viewingKey() {
        return this.#viewing.clone();
    }
    nullifierPublicKey() {
        return this.#nullifier.publicKey();
    }
    nullifierKey() {
        return this.#nullifier.clone();
    }
    shieldedAddress() {
        return ShieldedAddress.fromPublicKeys(this.signingPublicKey(), this.nullifierPublicKey(), this.viewingPublicKey());
    }
    ownerHash() {
        return bytes32(ownerHash(this.#signing.ownerProofInputHash(), this.nullifierPublicKey()));
    }
    compressedAddress() {
        return CompressedShieldedAddress.fromAddress(this.shieldedAddress());
    }
    sign(_message) {
        throw new KeypairError("KEYPAIR_PDA_CANNOT_SIGN");
    }
    nullifier(utxoHash, blinding) {
        return this.#nullifier.nullifier(utxoHash, blinding);
    }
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
    encryptSlot(recipient, plaintext, salt, slotIndex) {
        return this.#viewing.encryptSlot(recipient, plaintext, salt, slotIndex);
    }
    decryptUtxo(ciphertext, txViewingPublicKey, salt, slotIndex) {
        return this.#viewing.decryptUtxo(ciphertext, txViewingPublicKey, salt, slotIndex);
    }
    decryptSlotEphemeral(recipient, ciphertext, salt, slotIndex) {
        return this.#viewing.decryptSlotEphemeral(recipient, ciphertext, salt, slotIndex);
    }
    decryptRingDeposit(ciphertext, txViewingPublicKey, salt) {
        return this.#viewing.decryptRingDeposit(ciphertext, txViewingPublicKey, salt);
    }
    destroy() {
        this.#nullifier.destroy();
        this.#viewing.destroy();
    }
}
