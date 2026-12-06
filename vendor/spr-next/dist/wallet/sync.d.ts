import type { IndexerReader, KitRpcAccess } from "../client/ports.js";
import { type IndexerPollConfig, type IndexerRpcConfig } from "../client/retry.js";
import type { Address, RequestContext } from "../interface/types.js";
import { type ShieldedKeys } from "../transaction/wallet/keys.js";
import { type AssetBalance, type PrivateTransaction, type SyncReport, type Wallet } from "../transaction/wallet/state.js";
/** Kit access is required only when the wallet holds a mint the registry cannot resolve. */
export interface SyncClient extends Pick<IndexerReader, "getEncryptedUtxosByTags" | "getShieldedTransactionsByNullifiers" | "getShieldedTransactionsByTags"> {
    readonly solanaRpc?: KitRpcAccess["solanaRpc"];
    readonly commitment?: KitRpcAccess["commitment"];
    /** The client's own indexer config, the fallback for an unset `requireSlot` and `retry`. */
    readonly indexerConfig?: IndexerRpcConfig;
}
export interface SyncWalletConfig {
    /** Stable tags and nullifiers per indexer request. Defaults to 64. */
    readonly queryChunk?: number;
    /**
     * Solana transactions requested per indexer page, halved for the rest of the
     * sync while a page is too large. Defaults to Photon's maximum, 1000.
     */
    readonly pageLimit?: number;
    /**
     * Slot the indexer must have persisted before its answers are used. Unset
     * applies the client's configured `indexerConfig.requireSlot`, if any.
     */
    readonly requireSlot?: bigint;
    /** Unset applies the client's configured `indexerConfig.poll`. */
    readonly retry?: IndexerPollConfig;
}
export interface SplAssetRegistration {
    readonly assetId: bigint;
    readonly mint: Address;
}
/** Every on-chain SPL asset registration, an unsupported or partial scan fails, never reads as empty. */
export declare function fetchSplAssetRegistrations(registryRpc: KitRpcAccess, context?: RequestContext): Promise<readonly SplAssetRegistration[]>;
export declare function backfillAssetRegistry(wallet: Wallet, registryRpc: KitRpcAccess, context?: RequestContext): Promise<number>;
export interface SyncWalletInput {
    readonly wallet: Wallet;
    readonly keys: ShieldedKeys;
    readonly client: SyncClient;
    readonly config?: SyncWalletConfig;
}
export declare function syncWallet(input: SyncWalletInput, context?: RequestContext): Promise<SyncReport>;
/**
 * `after` runs inside the wallet's sync queue, once the commit landed and the
 * key session closed, no later sync starts before it settles.
 * @internal
 */
export declare function runLockedWalletSync<T>(input: SyncWalletInput, context: RequestContext | undefined, after: (report: SyncReport) => T | Promise<T>): Promise<T>;
export declare function getPrivateTokenBalances(wallet: Wallet): readonly AssetBalance[];
export declare function getPrivateTransactions(wallet: Wallet): readonly PrivateTransaction[];
