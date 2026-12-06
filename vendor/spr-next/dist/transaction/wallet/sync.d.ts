import type { Address, RequestContext } from "../../interface/types.js";
import type { ShieldedKeypair } from "../../keypair/shielded.js";
import type { IndexedShieldedTransaction } from "../instructions/transact.js";
import { type ShieldedKeys } from "./keys.js";
import { type AssetRegistry } from "../asset.js";
import { type AssetBalance, type Filter, type SyncReport, Wallet } from "./state.js";
interface DecryptTransactionsConfig {
    /** Recorded as `Wallet.lastSynced` once the sync commits, as `Wallet::sync` records `synced_at`. */
    readonly syncedAt?: bigint;
}
export interface PrivateBalances {
    balance(mint: Address, filter?: Filter): AssetBalance;
    balances(skipUtxos?: boolean): readonly AssetBalance[];
}
export declare function decryptTransactions(input: Readonly<{
    wallet: Wallet;
    keys: ShieldedKeys;
    transactions: readonly IndexedShieldedTransaction[];
    config?: DecryptTransactionsConfig;
    /** Forwarded to every batch the key holder answers. */
    context?: RequestContext | undefined;
}>): Promise<SyncReport>;
export declare function decryptTransactionsWorkerEquivalent(input: Parameters<typeof decryptTransactions>[0]): Promise<SyncReport>;
/** Decrypt a complete indexed history into a read-only balance view. */
export declare function decryptToBalances(input: Readonly<{
    keypair: ShieldedKeypair;
    registry: AssetRegistry;
    transactions: readonly IndexedShieldedTransaction[];
}>): Promise<PrivateBalances>;
export {};
