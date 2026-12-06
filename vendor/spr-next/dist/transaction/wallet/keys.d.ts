import type { Address, Bytes16, Bytes32, RequestContext } from "../../interface/types.js";
import { NullifierKey } from "../../keypair/nullifier-key.js";
import { X25519PublicKey } from "../../keypair/x25519.js";
import { ShieldedAddress, type ShieldedKeypair } from "../../keypair/shielded.js";
import { ViewingKey } from "../../keypair/viewing-key.js";
/**
 * Which cipher label a ciphertext was sealed under. Every UTXO ciphertext a
 * wallet can open is the transfer cipher keyed by ECDH between the wallet's
 * viewing key and the transaction's viewing key; only the ring-deposit
 * envelope uses its own label.
 */
export type DecryptLabel = "transfer" | "ringDeposit";
export interface DecryptRequest {
    readonly ciphertext: Uint8Array;
    /** Which of the wallet's viewing keys to open with; a retired key still opens what was sent to it. */
    readonly viewingPublicKey: X25519PublicKey;
    readonly txViewingPublicKey: X25519PublicKey;
    readonly salt: Bytes16;
    /** Zero for a ring deposit, which carries one envelope. */
    readonly slotIndex: number;
    readonly label: DecryptLabel;
}
export interface TransactionKeyRequest {
    readonly viewingPublicKey: X25519PublicKey;
    readonly firstNullifier: Bytes32;
}
/**
 * Every value the protocol derives from the nullifier secret. `nullifier`
 * spends a UTXO; the merge derivations produce its padded-slot nullifiers,
 * output blinding, private-transaction blinding, and the per-merge key of its
 * output ciphertext.
 */
export type DeriveRequest = Readonly<{
    kind: "nullifier";
    utxoHash: Bytes32;
    blinding: Bytes32;
}> | Readonly<{
    kind: "mergeDummyNullifier";
    firstNullifier: Bytes32;
    slotIndex: number;
}> | Readonly<{
    kind: "mergeOutputBlinding";
    firstNullifier: Bytes32;
}> | Readonly<{
    kind: "mergePrivateTxBlinding";
    firstNullifier: Bytes32;
}> | Readonly<{
    kind: "mergeOutputKey";
    firstNullifier: Bytes32;
}>;
/**
 * The privacy roles of one shielded wallet, exposed as the functions the
 * protocol needs of them and nothing more: no method returns a long-lived
 * secret, and every method takes a batch so a remote holder answers a sync or
 * a spend in one round trip per method.
 *
 * `decrypt` exposes only cipher output. Viewing role roots are derived from
 * the canonical local secret and are never returned by this capability.
 * Ciphertext is unauthenticated, so callers must verify decoded commitments
 * before accepting an output. Malformed requests reject the whole batch.
 *
 * Proving is the one place the nullifier secret is consumed rather than
 * derived from; it lives on the client-layer `ProofAuthority`, next to the
 * witness types it needs.
 *
 * Every batch method takes the caller's `RequestContext`: a sync or a build
 * that is cancelled or times out passes its signal on, so a remote holder
 * stops the round trip too. In-process keys have nothing to cancel and ignore
 * it.
 */
export interface ShieldedKeys {
    address(): ShieldedAddress;
    /** Every viewing key held, the current one first. Sync opens under each. */
    viewingPublicKeys(): readonly X25519PublicKey[];
    decrypt(requests: readonly DecryptRequest[], context?: RequestContext): Promise<readonly Uint8Array[]>;
    /** Fresh buffers owned by the caller, which wipes them after use. */
    derive(requests: readonly DeriveRequest[], context?: RequestContext): Promise<readonly Bytes32[]>;
    /** Fresh key objects; the caller destroys them. */
    transactionKeys(requests: readonly TransactionKeyRequest[], context?: RequestContext): Promise<readonly ViewingKey[]>;
}
/**
 * In-process keys. The counterpart of the enclave-backed implementation: the
 * same interface answered from a `ViewingKey` and a `NullifierKey` held here.
 */
export declare class LocalShieldedKeys implements ShieldedKeys {
    #private;
    private constructor();
    /** Copies the keypair's roles; the keypair stays the caller's. */
    static fromKeypair(keypair: ShieldedKeypair): LocalShieldedKeys;
    /**
     * Copies every key; the caller's objects stay the caller's. `viewingKeys`
     * lists the current key first and any retired keys after it, so outputs sent
     * before a rotation still open.
     */
    static fromKeys(input: Readonly<{
        address: ShieldedAddress;
        viewingKeys: readonly ViewingKey[];
        nullifierKey: NullifierKey;
    }>): LocalShieldedKeys;
    /**
     * The roles behind a Solana wallet: `derivationSeed` is that wallet's
     * Ed25519 signature over `ed25519DerivationMessage(publicKey)`, verified
     * here so a seed that is the right width but not that signature fails
     * before it derives anything.
     */
    static fromDerivationSeed(input: Readonly<{
        solanaPublicKey: Address;
        derivationSeed: Uint8Array;
    }>): LocalShieldedKeys;
    address(): ShieldedAddress;
    viewingPublicKeys(): readonly X25519PublicKey[];
    decrypt(requests: readonly DecryptRequest[]): Promise<readonly Uint8Array[]>;
    derive(requests: readonly DeriveRequest[]): Promise<readonly Bytes32[]>;
    /** A request this holder cannot answer rejects the whole batch; no key is created for the rest. */
    transactionKeys(requests: readonly TransactionKeyRequest[]): Promise<readonly ViewingKey[]>;
    /** Synchronous forms, for callers that hold the keys in-process. */
    decryptOne(request: DecryptRequest): Uint8Array;
    deriveOne(request: DeriveRequest): Bytes32;
    transactionKey(request: TransactionKeyRequest): ViewingKey;
    /**
     * Lends a copy of the nullifier key for the duration of `use`: the one
     * place the secret itself, not a derivation, is needed is the proof witness.
     * The copy is destroyed when `use` settles, so it must not be retained.
     */
    withNullifierKey<T>(use: (key: NullifierKey) => T): T;
    destroy(): void;
}
/**
 * Checks `keys` describes `identity` before anything is decrypted with it: a
 * key set for another wallet would decode nothing and silently report an
 * empty sync.
 */
export declare function checkKeysIdentity(keys: ShieldedKeys, identity: ShieldedAddress): void;
/**
 * The viewing public keys held, checked to lead with `identity`'s: sync opens
 * under each of them, and a set without the current key would open nothing
 * addressed to this wallet and report an empty sync.
 */
export declare function checkViewingPublicKeys(keys: ShieldedKeys, identity: ShieldedAddress): readonly X25519PublicKey[];
