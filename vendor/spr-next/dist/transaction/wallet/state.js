import { bytesKey } from "../../interface/bytes.js";
import { TransactionError } from "../error.js";
import { copy } from "../internal.js";
import { Utxo } from "../utxo.js";
import { AssetRegistry } from "../asset.js";
function matches(filter, utxo) {
    return utxo.amount >= filter.minAmount;
}
/**
 * Sender-side aggregate rows are indexed from here, above every leaf index a
 * tree can hand out, so they cannot collide with a received row.
 */
export const SENDER_HISTORY_ROW_BASE = 1n << 63n;
export function newViewingKeyEntry(viewingPublicKey, createdAt) {
    return Object.freeze({
        viewingPublicKey,
        createdAt,
    });
}
function snapshotViewingKeyEntry(value) {
    return Object.freeze({
        viewingPublicKey: value.viewingPublicKey,
        createdAt: value.createdAt,
    });
}
function copyUtxo(value) {
    return new Utxo({
        owner: value.owner,
        asset: value.asset,
        amount: value.amount,
        blinding: value.blinding,
        data: value.data,
        ...(value.ringProgramId === undefined ? {} : { ringProgramId: value.ringProgramId }),
    });
}
function snapshotUtxo(value) {
    return Object.freeze({
        ...value,
        utxo: copyUtxo(value.utxo),
        outputContext: Object.freeze({
            ...value.outputContext,
            hash: copy(value.outputContext.hash),
        }),
        nullifier: copy(value.nullifier),
        ...(value.dataHash === undefined ? {} : { dataHash: copy(value.dataHash) }),
        ...(value.ringDataHash === undefined ? {} : { ringDataHash: copy(value.ringDataHash) }),
    });
}
export class Wallet {
    identity;
    #registry;
    #viewingKeyHistory;
    #utxos = [];
    #transactions = [];
    #nullifiers = new Set();
    #lastSynced = 0n;
    /**
     * Checkpoint per stream and key: the slot through which everything matching
     * that key on that stream has been seen. The next sync resumes strictly
     * above it. Mirrors Rust's `Wallet::checkpoints`.
     *
     * Per key rather than one shared slot, because the key set GROWS. Tags
     * come from a local counter plus a window, and a second device spending
     * beyond that window makes the counter lag by more than the window absorbs.
     * A tag learned late must be scanned from the beginning even though other
     * tags have advanced far past those slots, so a single checkpoint would skip
     * those transactions permanently.
     *
     * Serialized in snapshot version 5, an older snapshot restores with no
     * checkpoints and rescans history once.
     */
    #syncCheckpoints = new Map();
    #revision = 0;
    #syncQueue = Promise.resolve();
    #reservations = [];
    #pendingSubmissions = [];
    constructor(input) {
        this.identity = input.identity;
        this.#registry = input.registry?.clone() ?? new AssetRegistry();
        this.#viewingKeyHistory = [newViewingKeyEntry(input.identity.viewingPublicKey, 0n)];
    }
    get registry() {
        return this.#registry.clone();
    }
    get viewingKeyHistory() {
        return this.#viewingKeyHistory.map(snapshotViewingKeyEntry);
    }
    /** Timestamp the last completed sync was told to record, zero before the first. */
    get lastSynced() {
        return this.#lastSynced;
    }
    /**
     * Slot this key's stream has been read through, or `undefined` for a key
     * never scanned -- which must start from the beginning, not from another
     * key's checkpoint.
     *
     * @internal
     */
    _syncCheckpoint(stream, key) {
        return this.#syncCheckpoints.get(`${stream}|${key}`);
    }
    /** @internal */
    _setSyncCheckpoint(stream, key, slot) {
        this.#syncCheckpoints.set(`${stream}|${key}`, slot);
    }
    /**
     * Forget the watermarks for nullifiers now known spent.
     *
     * A spent nullifier is never queried again, so its watermark is dead weight.
     * Without this the map grows with history even though the query set shrinks.
     *
     * @internal
     */
    _forgetNullifierCheckpoints(spent) {
        for (const nullifier of spent)
            this.#syncCheckpoints.delete(`nullifiers|${nullifier}`);
    }
    /** @internal */
    _checkpointEntries(stream) {
        const prefix = `${stream}|`;
        return [...this.#syncCheckpoints]
            .filter(([key]) => key.startsWith(prefix))
            .map(([key, slot]) => [key.slice(prefix.length), slot]);
    }
    registerAsset(assetId, mint) {
        this.#registry.insert(assetId, mint);
        this.#revision += 1;
    }
    /** Inserts when absent, `false` when the exact pair is present, a conflicting binding raises. */
    ensureAsset(assetId, mint) {
        const inserted = this.#registry.register(assetId, mint);
        if (inserted)
            this.#revision += 1;
        return inserted;
    }
    utxos() {
        return this.#utxos.map(snapshotUtxo);
    }
    privateTransactions() {
        return this.#transactions.map((transaction) => Object.freeze({ ...transaction, id: Object.freeze({ ...transaction.id }) }));
    }
    /**
     * The spendable default-ring balance of one registered mint. A mint the
     * wallet holds no UTXO for still has a balance of zero. Only an unknown mint
     * is a rejection.
     */
    balance(mint, filter) {
        const assetId = this.#registry.assetId(mint);
        const utxos = this.#utxos
            .filter((entry) => !entry.spent &&
            entry.utxo.asset === mint &&
            entry.utxo.ringProgramId === undefined &&
            (filter === undefined || matches(filter, entry.utxo)))
            .map((entry) => copyUtxo(entry.utxo));
        const amount = checkedBalance(utxos.reduce((sum, utxo) => sum + utxo.amount, 0n));
        return Object.freeze({ assetId, mint, amount, utxos: Object.freeze(utxos) });
    }
    /**
     * One spendable default-ring balance per mint the wallet holds an unspent
     * UTXO for, by asset id. Ring-bound UTXOs appear in `ringBalances`.
     */
    balances(skipUtxos = false) {
        return this.#assetBalances((entry) => entry.utxo.ringProgramId === undefined, skipUtxos);
    }
    ringBalances(skipUtxos = false) {
        const rings = [
            ...new Set(this.#utxos.flatMap((entry) => !entry.spent && entry.utxo.ringProgramId !== undefined ? [entry.utxo.ringProgramId] : [])),
        ].sort();
        return rings.map((ringProgramId) => Object.freeze({
            ringProgramId,
            assets: this.#assetBalances((entry) => entry.utxo.ringProgramId === ringProgramId, skipUtxos),
        }));
    }
    #assetBalances(eligible, skipUtxos) {
        const eligibleUtxos = this.#utxos.filter((entry) => !entry.spent && eligible(entry));
        const mints = new Set(eligibleUtxos.map((entry) => entry.utxo.asset));
        return [...mints]
            .map((mint) => {
            const utxos = eligibleUtxos
                .filter((entry) => entry.utxo.asset === mint)
                .map((entry) => copyUtxo(entry.utxo));
            const amount = checkedBalance(utxos.reduce((sum, utxo) => sum + utxo.amount, 0n));
            return Object.freeze({
                assetId: this.#registry.assetId(mint),
                mint,
                amount,
                utxos: Object.freeze(skipUtxos ? [] : utxos),
            });
        })
            .sort((left, right) => left.assetId < right.assetId ? -1 : left.assetId > right.assetId ? 1 : 0);
    }
    /** @internal */
    _state() {
        return {
            utxos: this.#utxos.map(snapshotUtxo),
            transactions: this.privateTransactions(),
            nullifiers: new Set(this.#nullifiers),
            viewingKeyHistory: this.viewingKeyHistory,
        };
    }
    /**
     * Omitting `viewingKeyHistory` leaves retained viewing-key history untouched, and
     * omitting `lastSynced` leaves the sync timestamp untouched.
     * @internal
     */
    _replace(input) {
        const hashes = new Set();
        for (const entry of input.utxos) {
            const hash = bytesKey(entry.outputContext.hash);
            if (hashes.has(hash)) {
                throw new TransactionError("TRANSACTION_DUPLICATE_OUTPUT", { hash });
            }
            hashes.add(hash);
        }
        this.#utxos = input.utxos.map(snapshotUtxo);
        this.#transactions = input.transactions.map((transaction) => Object.freeze({ ...transaction, id: Object.freeze({ ...transaction.id }) }));
        this.#nullifiers = new Set(input.nullifiers);
        // A spent nullifier is never queried again, so its watermark is dead weight.
        // Both key spaces are lowercase hex of the same bytes, so the sets line up.
        this._forgetNullifierCheckpoints(this.#nullifiers);
        const unspent = new Set(this.#utxos
            .filter((entry) => !entry.spent)
            .map((entry) => bytesKey(entry.outputContext.hash)));
        this.#reservations = this.#reservations.filter((reservation) => reservation.expiresAtMs === null
            ? reservation.utxoHashes.some((utxoHash) => unspent.has(bytesKey(utxoHash)))
            : reservation.utxoHashes.every((utxoHash) => unspent.has(bytesKey(utxoHash))));
        if (input.viewingKeyHistory !== undefined) {
            this.#viewingKeyHistory = input.viewingKeyHistory.map(snapshotViewingKeyEntry);
        }
        if (input.lastSynced !== undefined) {
            this.#lastSynced = input.lastSynced;
        }
        this.#revision += 1;
    }
    /** @internal Validates and commits in one synchronous step, never bumps the revision. */
    _reserveUtxos(input) {
        this.#sweepReservations(input.nowMs);
        const reserved = this._reservedUtxoKeys(input.nowMs);
        const known = new Map(this.#utxos.map((entry) => [bytesKey(entry.outputContext.hash), entry]));
        for (const utxoHash of input.utxoHashes) {
            const key = bytesKey(utxoHash);
            const entry = known.get(key);
            if (entry === undefined || entry.spent) {
                throw new TransactionError("TRANSACTION_RESERVED_NOTE_UNAVAILABLE", { hash: key });
            }
            if (reserved.has(key)) {
                throw new TransactionError("TRANSACTION_NOTE_RESERVED", { hash: key });
            }
        }
        const reservation = Object.freeze({
            id: randomReservationId(),
            utxoHashes: Object.freeze(input.utxoHashes.map((utxoHash) => copy(utxoHash))),
            expiresAtMs: input.ttlMs === null ? null : input.nowMs + input.ttlMs,
        });
        this.#reservations.push(reservation);
        return reservation;
    }
    /** @internal A swept reservation stays gone. */
    _extendReservation(input) {
        this.#reservations = this.#reservations.map((reservation) => reservation.id === input.id && reservation.expiresAtMs !== null
            ? Object.freeze({ ...reservation, expiresAtMs: input.nowMs + input.ttlMs })
            : reservation);
    }
    /** @internal Idempotent. */
    _releaseReservation(id) {
        this.#reservations = this.#reservations.filter((reservation) => reservation.id !== id);
    }
    /** @internal */
    _activeReservations(nowMs) {
        return this.#reservations.filter((reservation) => reservation.expiresAtMs === null || reservation.expiresAtMs > nowMs);
    }
    /** @internal Hex hashes of every UTXO an unexpired reservation holds. */
    _reservedUtxoKeys(nowMs) {
        const keys = new Set();
        for (const reservation of this._activeReservations(nowMs)) {
            for (const utxoHash of reservation.utxoHashes)
                keys.add(bytesKey(utxoHash));
        }
        return keys;
    }
    #sweepReservations(nowMs) {
        const unspent = new Set(this.#utxos
            .filter((entry) => !entry.spent)
            .map((entry) => bytesKey(entry.outputContext.hash)));
        this.#reservations = this.#reservations.filter((reservation) => (reservation.expiresAtMs === null || reservation.expiresAtMs > nowMs) &&
            (reservation.expiresAtMs === null
                ? reservation.utxoHashes.some((utxoHash) => unspent.has(bytesKey(utxoHash)))
                : reservation.utxoHashes.every((utxoHash) => unspent.has(bytesKey(utxoHash)))));
    }
    /** @internal Serialization only, includes expired entries. */
    _reservationEntries() {
        return this.#reservations;
    }
    /** @internal */
    _restoreReservations(reservations) {
        const unspent = new Set(this.#utxos
            .filter((entry) => !entry.spent)
            .map((entry) => bytesKey(entry.outputContext.hash)));
        this.#reservations = reservations.filter((reservation) => reservation.expiresAtMs === null
            ? reservation.utxoHashes.some((utxoHash) => unspent.has(bytesKey(utxoHash)))
            : reservation.utxoHashes.every((utxoHash) => unspent.has(bytesKey(utxoHash))));
    }
    pendingSubmissions() {
        return this.#pendingSubmissions.map((pending) => ({
            ...pending,
            intentHash: copy(pending.intentHash),
            utxoHashes: pending.utxoHashes.map((hash) => copy(hash)),
        }));
    }
    /** @internal */
    _setPendingSubmission(pending) {
        this.#pendingSubmissions = [
            ...this.#pendingSubmissions.filter((entry) => entry.id !== pending.id),
            {
                ...pending,
                intentHash: copy(pending.intentHash),
                utxoHashes: pending.utxoHashes.map((hash) => copy(hash)),
            },
        ];
    }
    /** @internal */
    _removePendingSubmission(id) {
        this.#pendingSubmissions = this.#pendingSubmissions.filter((entry) => entry.id !== id);
    }
    /** @internal */
    get _revision() {
        return this.#revision;
    }
    /** @internal Serializes read-modify-write spans. */
    _withSyncLock(run) {
        const next = this.#syncQueue.then(() => run(), () => run());
        this.#syncQueue = next.catch(() => undefined);
        return next;
    }
    /** @internal Mutating the copy leaves the origin untouched. */
    _clone() {
        const clone = new Wallet({ identity: this.identity, registry: this.#registry });
        clone._replace({ ...this._state(), lastSynced: this.#lastSynced });
        for (const [key, slot] of this.#syncCheckpoints) {
            clone.#syncCheckpoints.set(key, slot);
        }
        clone.#reservations = [...this.#reservations];
        clone.#pendingSubmissions = [...this.#pendingSubmissions];
        return clone;
    }
    /**
     * Rows, checkpoints, and registry additions land in one synchronous step, a
     * revision moved by another writer since the snapshot refuses the commit.
     * @internal
     */
    _commitSync(delta, expectedRevision) {
        if (this.#revision !== expectedRevision) {
            throw new TransactionError("TRANSACTION_WALLET_STATE_STALE");
        }
        const hashes = new Set();
        for (const entry of delta.utxos) {
            const hash = bytesKey(entry.outputContext.hash);
            if (hashes.has(hash)) {
                throw new TransactionError("TRANSACTION_DUPLICATE_OUTPUT", { hash });
            }
            hashes.add(hash);
        }
        // A conflicting addition must not leave earlier ones applied, the clone
        // absorbs the throw before the real registry changes.
        const staged = this.#registry.clone();
        for (const addition of delta.registryAdditions) {
            staged.register(addition.assetId, addition.mint);
        }
        for (const addition of delta.registryAdditions) {
            this.#registry.register(addition.assetId, addition.mint);
        }
        // Checkpoints land before `_replace`, a checkpoint for a nullifier spent
        // in the same delta is pruned within the same commit.
        for (const stream of ["transactions", "proofless", "nullifiers"]) {
            for (const [key, slot] of delta.checkpoints[stream]) {
                this._setSyncCheckpoint(stream, key, slot);
            }
        }
        this._replace({
            utxos: delta.utxos,
            transactions: delta.transactions,
            nullifiers: delta.nullifiers,
            viewingKeyHistory: delta.viewingKeyHistory,
            lastSynced: delta.lastSynced,
        });
    }
}
function randomReservationId() {
    const bytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes);
    return bytesKey(bytes);
}
function checkedBalance(amount) {
    if (amount > 0xffffffffffffffffn) {
        throw new TransactionError("TRANSACTION_WALLET_BALANCE_OVERFLOW");
    }
    return amount;
}
