import type { Address } from "../interface/types.js";
/** @internal */
export declare function checkedAddress(value: Address, field: string): void;
/**
 * @internal The budget a legacy transaction received per instruction. A
 * deposit, a registration or a ring deposit has never needed more, and a
 * version 1 transaction budgets zero units for what it does not name.
 */
export declare const DEFAULT_COMPUTE_UNIT_LIMIT = 200000;
/** @internal */
export declare function checkedComputeUnitLimit(value: number): number;
/** @internal */
export declare function checkedPriorityFee(value: bigint | undefined): void;
