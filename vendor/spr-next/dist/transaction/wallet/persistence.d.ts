import type { Address, Signature } from "../../interface/types.js";
import { type DataRecord } from "../data.js";
import { Wallet, type PrivateTransactionDirection, type PrivateTransactionKind } from "./state.js";
interface SerializedViewingKeyEntry {
    readonly viewingPublicKey: string;
    readonly createdAt: string;
}
interface SerializedDataRecord {
    readonly kind: DataRecord["kind"];
    readonly bytes: string;
}
interface SerializedWalletUtxo {
    readonly owner: string;
    readonly asset: Address;
    readonly amount: string;
    readonly blinding: string;
    readonly data: readonly SerializedDataRecord[];
    readonly ringProgramId?: Address;
    readonly outputContext: Readonly<{
        hash: string;
        tree: Address;
        leafIndex: string;
    }>;
    readonly nullifier: string;
    readonly dataHash?: string;
    readonly ringDataHash?: string;
    readonly spent: boolean;
}
interface SerializedPrivateTransaction {
    readonly id: Readonly<{
        signature: Signature;
        slot: string;
        index: string;
    }>;
    readonly kind: PrivateTransactionKind;
    readonly direction: PrivateTransactionDirection;
    readonly status: "confirmed";
    readonly asset: Address;
    readonly amount: string;
    readonly counterpartyViewingPublicKey?: string;
}
export interface SerializedSyncCheckpoint {
    /** Lowercase hex of the tag or nullifier the checkpoint belongs to. */
    readonly key: string;
    /** Decimal slot through which every match of the key has been seen. */
    readonly slot: string;
}
export interface SerializedSyncCheckpoints {
    readonly transactions: readonly SerializedSyncCheckpoint[];
    readonly proofless: readonly SerializedSyncCheckpoint[];
    readonly nullifiers: readonly SerializedSyncCheckpoint[];
}
/** Version 3 wire names remain frozen for persisted snapshot compatibility. */
export interface SerializedNoteReservation {
    readonly id: string;
    readonly noteHashes: readonly string[];
    readonly expiresAtMs: string | null;
}
/**
 * Versioned, JSON-safe wallet state. It contains private UTXO plaintext and
 * blindings, but never signing, nullifier, or viewing secrets. Applications
 * must still encrypt it at rest.
 */
export interface SerializedWalletState {
    readonly version: 5;
    readonly identity: Readonly<{
        signingPublicKey: string;
        nullifierPublicKey: string;
        viewingPublicKey: string;
    }>;
    readonly assets: readonly Readonly<{
        assetId: string;
        mint: Address;
    }>[];
    readonly viewingKeyHistory: readonly SerializedViewingKeyEntry[];
    readonly utxos: readonly SerializedWalletUtxo[];
    readonly transactions: readonly SerializedPrivateTransaction[];
    readonly nullifiers: readonly string[];
    readonly lastSynced: string;
    readonly syncCheckpoints: SerializedSyncCheckpoints;
    readonly reservations: readonly SerializedNoteReservation[];
    readonly pendingSubmissions: readonly Readonly<{
        id: string;
        intentHash: string;
        noteHashes: readonly string[];
        attempts: number;
        signature: Signature;
        lastValidBlockHeight: string;
    }>[];
}
export declare function serializeWallet(wallet: Wallet): string;
export declare function deserializeWallet(serialized: string): Wallet;
export {};
