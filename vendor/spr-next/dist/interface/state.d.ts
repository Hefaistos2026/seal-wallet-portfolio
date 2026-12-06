import type { TreeFeeSchedule } from "./types.js";
export declare const StateDiscriminator: Readonly<{
    readonly treeAccount: 1;
    readonly protocolConfig: 3;
    readonly ringConfig: 4;
    readonly splAssetRegistry: 5;
    readonly splAssetCounter: 6;
    readonly cache: 7;
}>;
/**
 * The merge output encryption scheme an owner's registry record accepts.
 * `Disabled` rejects every default merge for the owner; any other scheme lets
 * any caller merge for the owner with exactly that scheme.
 */
export declare const MergeEncryptionScheme: Readonly<{
    readonly Disabled: 0;
    readonly PoseidonCtrV1: 1;
}>;
export type MergeEncryptionScheme = (typeof MergeEncryptionScheme)[keyof typeof MergeEncryptionScheme];
/** @internal */
export declare function isMergeEncryptionScheme(value: unknown): value is MergeEncryptionScheme;
export declare const CACHE_CAPACITY = 36;
export declare const CACHE_ACCOUNT_SIZE = 1228;
export declare const FIRST_ASSET_ID = 2n;
export declare const STATE_HEIGHT = 32;
/** Final roots for the latest 500 slots that actually updated the state tree. */
export declare const STATE_ROOT_HISTORY_CAPACITY = 500;
export declare const NULLIFIER_TREE_INPUT_QUEUE_ZKP_BATCH_SIZE = 4999n;
export declare const NULLIFIER_TREE_HEIGHT = 40;
/** One queue batch spans the full 100-root history window. */
export declare const NULLIFIER_TREE_ROOT_HISTORY_CAPACITY = 100;
export declare const NULLIFIER_TREE_INPUT_QUEUE_BATCH_SIZE: bigint;
export declare const DEFAULT_FEE_PER_TREE_LAMPORTS = 5000n;
export declare const AT_COST_APPEND_REIMBURSEMENT_LAMPORTS = 5000n;
export declare const AT_COST_CLOSE_REIMBURSEMENT_LAMPORTS = 88n;
export declare function defaultTreeFees(): TreeFeeSchedule;
export declare const PROTOCOL_CONFIG_SIZE = 166;
export declare const TREE_ACCOUNT_SIZE = 40080;
export declare const TREE_ALLOCATION_STEP: number;
export declare const TREE_CREATION_STEP_COUNT: number;
export declare const TREE_FEES_OFFSET = 8;
export declare const TREE_FEE_BALANCE_OFFSET = 32;
export declare const STATE_ROOT_OFFSET = 80;
export declare const UTXO_ROOT_HISTORY_CURSOR_OFFSET = 112;
export declare const UTXO_ROOT_HISTORY_LEN_OFFSET = 114;
export declare const UTXO_ROOT_HISTORY_CAPACITY_OFFSET = 116;
export declare const UTXO_SUBTREES_LEN_OFFSET = 118;
export declare const UTXO_ROOT_HISTORY_OFFSET = 1152;
export declare const UTXO_ROOT_HISTORY_CAPACITY = 500;
export declare const NULLIFIER_ROOT_HISTORY_CURSOR_OFFSET = 17224;
export declare const NULLIFIER_ROOT_HISTORY_OFFSET = 17232;
