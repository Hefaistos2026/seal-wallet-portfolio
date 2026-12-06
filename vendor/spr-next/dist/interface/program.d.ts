import type { Bytes32, TreeFeeSchedule } from "./types.js";
export interface NullifierTreeParams {
    readonly inputQueueBatchSize: bigint;
    readonly inputQueueZkpBatchSize: bigint;
    readonly height: number;
}
export interface CreateTreeData {
    readonly treeId: number;
    readonly nullifierParams: NullifierTreeParams;
    readonly fees: TreeFeeSchedule;
}
export declare const SHIELDED_POOL_PROGRAM_ID: import("@solana/kit").Address<"ring1GaLCuJnkUMVkX2JeZLTTX17wKsV4fZmPVzXANW">;
export declare const USER_REGISTRY_PROGRAM_ID: import("@solana/kit").Address<"regy3WAeRXMYuMYxr5iK3Bf9Arr3PcxGxyzAddbiqDQ">;
export declare const SOL_INTERFACE: import("@solana/kit").Address;
export declare const SHIELDED_POOL_CPI_AUTHORITY: import("@solana/kit").Address;
export declare const SPL_TOKEN_PROGRAM_ID: import("@solana/kit").Address<"TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA">;
export declare const SPL_TOKEN_2022_PROGRAM_ID: import("@solana/kit").Address<"TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb">;
export declare const ASSOCIATED_TOKEN_PROGRAM_ID: import("@solana/kit").Address<"ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL">;
export declare const DUMMY_DOMAIN: 1;
export declare const ADDRESS_DOMAIN: 2;
export declare const UTXO_DOMAIN: 3;
/**
 * @internal Mirrors Rust `ZERO_NULLIFIER_PUBKEY`, `Poseidon(0)`: the nullifier
 * public key of the zero secret, which address inputs and ring namespace
 * entries commit to.
 */
export declare const ZERO_NULLIFIER_PK: Bytes32;
export declare const InstructionTag: Readonly<{
    readonly createProtocolConfig: 0;
    readonly updateProtocolConfig: 1;
    readonly createTree: 2;
    readonly pauseTree: 3;
    readonly setTreeFees: 4;
    readonly claimTreeLamports: 5;
    readonly createAssetCounter: 6;
    readonly createSplInterface: 7;
    readonly createRingConfig: 8;
    readonly updateRingConfig: 9;
    readonly updateRingConfigOwner: 10;
    readonly setRingActivation: 11;
    readonly batchUpdateNullifierTree: 12;
    readonly closeNullifierPdas: 13;
    readonly emitEvent: 14;
    readonly deposit: 15;
    readonly transact: 16;
    readonly mergeTransact: 17;
    readonly ringDeposit: 18;
    readonly ringTransact: 19;
    readonly ringMergeTransact: 20;
    readonly ringAuthorityTransact: 21;
    readonly createCache: 22;
    readonly closeCache: 23;
}>;
export type InstructionTag = (typeof InstructionTag)[keyof typeof InstructionTag];
export declare function nullifierTreeParams(): NullifierTreeParams;
