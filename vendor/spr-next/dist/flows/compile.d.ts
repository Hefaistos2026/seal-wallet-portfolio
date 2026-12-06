import type { LatestBlockhash } from "../client/kit.js";
import type { Shape } from "../interface/shape.js";
import type { Address, Instruction, Transaction } from "../interface/types.js";
/**
 * Every account the pool, the registry and a settlement touch fits well under
 * this. A version 1 transaction budgets zero bytes of account data when the
 * field is left out, so it is always sent.
 */
export declare const LOADED_ACCOUNTS_DATA_SIZE_LIMIT: number;
/** @internal */
export interface TransactionCompilerOptions {
    readonly feePayer: Address;
    readonly lifetime: LatestBlockhash;
    /** The payload, appended after the setup instructions. */
    readonly instructions: readonly Instruction[];
    /** Carried in the version 1 header. Unset budgets zero units, so it is required. */
    readonly computeUnitLimit: number;
    /** The whole transaction's fee, not a price per compute unit. */
    readonly priorityFeeLamports?: bigint;
    readonly setupInstructions?: readonly Instruction[];
    /** Names the proof shape when the compiled bytes exceed the limit. */
    readonly sizeShape?: Shape;
}
/** @internal One compile path, refused past the version 1 size limit. */
export declare function compileUnsignedTransaction(options: TransactionCompilerOptions): Transaction;
/** @internal A caller-supplied transaction still has to be version 1. */
export declare function assertVersion1Transaction(transaction: Transaction): void;
