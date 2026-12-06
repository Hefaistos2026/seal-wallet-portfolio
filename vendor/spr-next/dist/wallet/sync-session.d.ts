import type { Address, Bytes32 } from "../interface/types.js";
import type { CheckpointStream, SyncDelta } from "../transaction/wallet/state.js";
import { Wallet } from "../transaction/wallet/state.js";
/** @internal */
export interface WalletSyncSession {
    readonly staging: Wallet;
    readonly checkpoints: Readonly<Record<CheckpointStream, Map<string, bigint>>>;
    readonly registryAdditions: {
        assetId: bigint;
        mint: Address;
    }[];
    readonly baseRevision: number;
}
/** @internal */
export declare function beginSyncSession(wallet: Wallet): WalletSyncSession;
/** @internal Session advances shadow the committed value. */
export declare function sessionCheckpoint(session: WalletSyncSession, stream: CheckpointStream, key: string): bigint | undefined;
/** @internal */
export declare function advanceSessionCheckpoints(session: WalletSyncSession, stream: CheckpointStream, keys: readonly Bytes32[], slot: bigint): void;
/** @internal */
export declare function ensureSessionAsset(session: WalletSyncSession, assetId: bigint, mint: Address): boolean;
/** @internal */
export declare function sealSyncDelta(session: WalletSyncSession): SyncDelta;
