import type { ChainReader, MergeAssembler, ProofDataSourceContext, TreeContext, WalletKeys } from "../client/ports.js";
import type { Address, Bytes32, RequestContext, Transaction } from "../interface/types.js";
import type { PreparedMerge } from "../transaction/instructions/builders.js";
import type { ShieldedKeys } from "../transaction/wallet/keys.js";
import type { Wallet } from "../transaction/wallet/state.js";
import { type ApprovalHandler } from "../transaction/wallet/intent.js";
/** @internal */
export interface MergeParams {
    readonly wallet: Wallet;
    readonly keys: ShieldedKeys;
    readonly asset: Address;
    readonly inputs?: readonly Bytes32[];
}
/** @internal */
export interface CreatedMerge {
    readonly prepared: PreparedMerge;
    readonly numInputs: number;
    readonly mergedAmount: bigint;
    readonly tree: Address;
    readonly reservationId: string;
}
/** @internal */
export declare function createMerge(params: MergeParams, context?: RequestContext): Promise<CreatedMerge>;
export type MergeClient = MergeAssembler & TreeContext & Pick<ChainReader, "getAccount"> & ProofDataSourceContext;
export interface MergeTransactionParams {
    readonly client: MergeClient;
    readonly wallet: Wallet;
    readonly keys: WalletKeys;
    readonly feePayer: Address;
    readonly asset?: Address;
    /** Up to `MAX_MERGE_INPUTS` named notes, else the `MERGE_INPUT_COUNT` smallest. */
    readonly inputs?: readonly Bytes32[];
    readonly approve?: ApprovalHandler;
}
export declare function buildMergeTransaction(input: MergeTransactionParams, context?: RequestContext): Promise<Transaction>;
