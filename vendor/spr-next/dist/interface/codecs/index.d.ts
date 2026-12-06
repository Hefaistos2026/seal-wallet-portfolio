import type { Address, Bytes32, CacheAccount, CreateCacheData, DepositInstructionData, MergeTransactInstructionData, OwnerTag, ProtocolConfigAccount, RingDepositInstructionData, SplAssetCounterAccount, SplAssetRegistryAccount, TransactExternalData, TransactInstructionData, TransactOutput, TreeContext, RingConfigAccount, TreeFeeSchedule, TreeFees, TreeHeadRoots } from "../types.js";
import type { CreateTreeData } from "../program.js";
import { Writer } from "../internal.js";
export declare function encodeDepositInstructionData(value: DepositInstructionData): Uint8Array;
export declare function encodeRingDepositInstructionData(value: RingDepositInstructionData): Uint8Array;
/** Decodes the unchanged SPP deposit wire, including its u16 ciphertext lengths. */
export declare function decodeRingDepositInstructionData(bytes: Uint8Array): RingDepositInstructionData;
/** Borsh `TreeFeeSchedule`: three u64 LE. */
export declare function encodeTreeFeeSchedule(value: TreeFeeSchedule): Uint8Array;
export declare function decodeTreeFeeSchedule(bytes: Uint8Array): TreeFeeSchedule;
/** Borsh `CreateTreeData { tree_id: u16, nullifier_params, fees }`. */
export declare function encodeCreateTreeData(value: CreateTreeData): Uint8Array;
/** Mirrors Rust `TreeContext`, the root history positions of one input tree. */
export declare function writeTreeContext(writer: Writer, value: TreeContext): void;
export declare function writeOwnerTag(writer: Writer, value: OwnerTag): void;
export declare function writeTransactOutput(writer: Writer, value: TransactOutput): void;
export declare function encodeTransactExternalData(value: TransactExternalData): Uint8Array;
/**
 * The `transact` instruction data without the leading `InstructionTag.transact`
 * byte. A program forwarding it to the shielded pool through a CPI prepends
 * that tag, as Rust `SppTransactAccounts::invoke` does.
 */
export declare function encodeTransactInstructionData(value: TransactInstructionData): Uint8Array;
export declare function encodeMergeTransactInstructionData(value: MergeTransactInstructionData): Uint8Array;
export declare function mergeExternalDataHash(input: Readonly<{
    instructionTag: number;
    expiryUnixTs: bigint;
    outputUtxoHash: Bytes32;
    cache?: Readonly<{
        address: Address;
        slot: number;
    }>;
}>): Bytes32;
export declare function encodeCreateCacheData(value: CreateCacheData): Uint8Array;
export declare function decodeProtocolConfigAccount(bytes: Uint8Array): ProtocolConfigAccount;
export declare function decodeTreeId(bytes: Uint8Array): number;
/**
 * Reads the fee schedule and accrued fee balance from a full tree account.
 * The tree header is `discriminator, state, tree_id, padding[4], fees, fee_balance`.
 */
export declare function decodeTreeFees(bytes: Uint8Array): TreeFees;
/** Mirrors Rust `current_roots`, the nullifier index is the slot before the write cursor. */
export declare function decodeTreeHeadRoots(bytes: Uint8Array): TreeHeadRoots;
export declare function decodeSplAssetCounterAccount(bytes: Uint8Array): SplAssetCounterAccount;
export declare function decodeSplAssetRegistryAccount(bytes: Uint8Array): SplAssetRegistryAccount;
export declare function decodeCacheAccount(bytes: Uint8Array): CacheAccount;
export declare function decodeRingConfigAccount(bytes: Uint8Array): RingConfigAccount;
