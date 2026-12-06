import type { Address, Bytes32, Signature } from "../../interface/types.js";
import type { X25519PublicKey } from "../../keypair/x25519.js";
import type { ShieldedAddress } from "../../keypair/shielded.js";
import { Utxo } from "../utxo.js";
import { AssetRegistry } from "../asset.js";
export interface AssetBalance {
    readonly assetId: bigint;
    readonly mint: Address;
    readonly amount: bigint;
    readonly utxos: readonly Utxo[];
}
/** Holdings bound to one ring, never selectable by the default spend path. */
export interface RingBalance {
    readonly ringProgramId: Address;
    readonly assets: readonly AssetBalance[];
}
/** Narrows which unspent UTXOs a balance counts. */
export type Filter = Readonly<{
    kind: "minAmount";
    minAmount: bigint;
}>;
/**
 * Stable identity of one history row. `index` discriminates rows within a
 * transaction: received outputs use the UTXO leaf index where the indexer
 * supplies one, and sender-side aggregate rows use a high local range.
 */
export interface PrivateTransactionId {
    readonly signature: Signature;
    readonly slot: bigint;
    readonly index: bigint;
}
/**
 * Sender-side aggregate rows are indexed from here, above every leaf index a
 * tree can hand out, so they cannot collide with a received row.
 */
export declare const SENDER_HISTORY_ROW_BASE: bigint;
export type PrivateTransactionKind = "deposit" | "privateTransfer" | "ringEntry" | "publicWithdrawal" | "split" | "merge";
export type PrivateTransactionDirection = "inbound" | "outbound" | "selfTransfer";
/**
 * Streams the wallet keeps checkpoints in.
 *
 * They are separate because reaching the tip of one says nothing about the
 * others, and sharing a checkpoint would skip rows in whichever stream is
 * behind. `transactions` and `proofless` are keyed by view tag; `nullifiers`
 * by nullifier.
 */
export type CheckpointStream = "transactions" | "proofless" | "nullifiers";
/** @internal */
export type SyncCheckpointAdvances = Readonly<Record<CheckpointStream, ReadonlyMap<string, bigint>>>;
/** @internal Submission reservations end only after settlement or an observed spend. */
export interface UtxoReservation {
    readonly id: string;
    readonly utxoHashes: readonly Bytes32[];
    readonly expiresAtMs: bigint | null;
}
export interface PendingWalletSubmission {
    readonly id: string;
    readonly intentHash: Bytes32;
    readonly utxoHashes: readonly Bytes32[];
    readonly attempts: number;
    readonly signature: Signature;
    readonly lastValidBlockHeight: bigint;
}
/** @internal */
export interface SyncDelta {
    readonly utxos: readonly WalletUtxo[];
    readonly transactions: readonly PrivateTransaction[];
    readonly nullifiers: ReadonlySet<string>;
    readonly viewingKeyHistory: readonly ViewingKeyEntry[];
    readonly lastSynced: bigint;
    readonly checkpoints: SyncCheckpointAdvances;
    readonly registryAdditions: readonly Readonly<{
        assetId: bigint;
        mint: Address;
    }>[];
}
/**
 * A history row is reconstructed from an indexed transaction, so it exists only
 * once that transaction has landed. Nothing stages a locally submitted transfer
 * into the history ahead of a sync, in either language, so `confirmed` is the
 * only state a row can be in.
 */
export type PrivateTransactionStatus = "confirmed";
export interface PrivateTransaction {
    readonly id: PrivateTransactionId;
    readonly kind: PrivateTransactionKind;
    readonly direction: PrivateTransactionDirection;
    readonly status: PrivateTransactionStatus;
    readonly asset: Address;
    readonly amount: bigint;
    readonly counterpartyViewingPublicKey?: X25519PublicKey;
}
export interface SyncReport {
    readonly storedUtxos: number;
    readonly unparsedTransactions: number;
    readonly undecryptableCandidates: number;
    /**
     * Compact asset ids that failed to decode because the wallet's registry did
     * not know them, ascending. The client sync layer uses this to lazily
     * backfill the registry from chain and retry; it stays empty when every id is
     * known.
     */
    readonly unknownAssetIds: readonly bigint[];
    /**
     * Merge asset fields that could not be resolved through the wallet's
     * registry. The client sync layer backfills the registry only when this or
     * `unknownAssetIds` is non-empty.
     */
    readonly unknownAssetFields: readonly Bytes32[];
}
/**
 * A viewing public key retained for historical deposit discovery and
 * decryption after key rotation.
 */
export interface ViewingKeyEntry {
    readonly viewingPublicKey: X25519PublicKey;
    readonly createdAt: bigint;
}
export declare function newViewingKeyEntry(viewingPublicKey: X25519PublicKey, createdAt: bigint): ViewingKeyEntry;
export interface WalletUtxo {
    readonly utxo: Utxo;
    readonly outputContext: Readonly<{
        hash: Bytes32;
        tree: Address;
        leafIndex: bigint;
    }>;
    readonly nullifier: Bytes32;
    readonly dataHash?: Bytes32;
    readonly ringDataHash?: Bytes32;
    readonly spent: boolean;
}
export declare class Wallet {
    #private;
    readonly identity: ShieldedAddress;
    constructor(input: Readonly<{
        identity: ShieldedAddress;
        registry?: AssetRegistry;
    }>);
    get registry(): AssetRegistry;
    get viewingKeyHistory(): readonly ViewingKeyEntry[];
    /** Timestamp the last completed sync was told to record, zero before the first. */
    get lastSynced(): bigint;
    /**
     * Slot this key's stream has been read through, or `undefined` for a key
     * never scanned -- which must start from the beginning, not from another
     * key's checkpoint.
     *
     * @internal
     */
    _syncCheckpoint(stream: CheckpointStream, key: string): bigint | undefined;
    /** @internal */
    _setSyncCheckpoint(stream: CheckpointStream, key: string, slot: bigint): void;
    /**
     * Forget the watermarks for nullifiers now known spent.
     *
     * A spent nullifier is never queried again, so its watermark is dead weight.
     * Without this the map grows with history even though the query set shrinks.
     *
     * @internal
     */
    _forgetNullifierCheckpoints(spent: ReadonlySet<string>): void;
    /** @internal */
    _checkpointEntries(stream: CheckpointStream): readonly (readonly [string, bigint])[];
    registerAsset(assetId: bigint, mint: Address): void;
    /** Inserts when absent, `false` when the exact pair is present, a conflicting binding raises. */
    ensureAsset(assetId: bigint, mint: Address): boolean;
    utxos(): readonly WalletUtxo[];
    privateTransactions(): readonly PrivateTransaction[];
    /**
     * The spendable default-ring balance of one registered mint. A mint the
     * wallet holds no UTXO for still has a balance of zero. Only an unknown mint
     * is a rejection.
     */
    balance(mint: Address, filter?: Filter): AssetBalance;
    /**
     * One spendable default-ring balance per mint the wallet holds an unspent
     * UTXO for, by asset id. Ring-bound UTXOs appear in `ringBalances`.
     */
    balances(skipUtxos?: boolean): readonly AssetBalance[];
    ringBalances(skipUtxos?: boolean): readonly RingBalance[];
    /** @internal */
    _state(): Readonly<{
        utxos: readonly WalletUtxo[];
        transactions: readonly PrivateTransaction[];
        nullifiers: ReadonlySet<string>;
        viewingKeyHistory: readonly ViewingKeyEntry[];
    }>;
    /**
     * Omitting `viewingKeyHistory` leaves retained viewing-key history untouched, and
     * omitting `lastSynced` leaves the sync timestamp untouched.
     * @internal
     */
    _replace(input: Readonly<{
        utxos: readonly WalletUtxo[];
        transactions: readonly PrivateTransaction[];
        nullifiers: ReadonlySet<string>;
        viewingKeyHistory?: readonly ViewingKeyEntry[];
        lastSynced?: bigint;
    }>): void;
    /** @internal Validates and commits in one synchronous step, never bumps the revision. */
    _reserveUtxos(input: Readonly<{
        utxoHashes: readonly Bytes32[];
        nowMs: bigint;
        ttlMs: bigint | null;
    }>): UtxoReservation;
    /** @internal A swept reservation stays gone. */
    _extendReservation(input: Readonly<{
        id: string;
        nowMs: bigint;
        ttlMs: bigint;
    }>): void;
    /** @internal Idempotent. */
    _releaseReservation(id: string): void;
    /** @internal */
    _activeReservations(nowMs: bigint): readonly UtxoReservation[];
    /** @internal Hex hashes of every UTXO an unexpired reservation holds. */
    _reservedUtxoKeys(nowMs: bigint): ReadonlySet<string>;
    /** @internal Serialization only, includes expired entries. */
    _reservationEntries(): readonly UtxoReservation[];
    /** @internal */
    _restoreReservations(reservations: readonly UtxoReservation[]): void;
    pendingSubmissions(): readonly PendingWalletSubmission[];
    /** @internal */
    _setPendingSubmission(pending: PendingWalletSubmission): void;
    /** @internal */
    _removePendingSubmission(id: string): void;
    /** @internal */
    get _revision(): number;
    /** @internal Serializes read-modify-write spans. */
    _withSyncLock<T>(run: () => Promise<T>): Promise<T>;
    /** @internal Mutating the copy leaves the origin untouched. */
    _clone(): Wallet;
    /**
     * Rows, checkpoints, and registry additions land in one synchronous step, a
     * revision moved by another writer since the snapshot refuses the commit.
     * @internal
     */
    _commitSync(delta: SyncDelta, expectedRevision: number): void;
}
