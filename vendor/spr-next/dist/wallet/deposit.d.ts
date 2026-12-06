import type { BlockhashProvider, ChainReader, TreeContext } from "../client/ports.js";
import type { Address, AssetDeposit, Bytes32, DepositAsset, Instruction, RequestContext, Transaction } from "../interface/types.js";
import { ShieldedAddress } from "../keypair/shielded.js";
/** @internal */
export interface DepositParams {
    readonly recipient: ShieldedAddress;
    readonly asset: Address;
    readonly amount: bigint;
    readonly depositor?: Address;
    readonly splTokenAccount?: Address;
    readonly splTokenProgram?: Address | null;
    readonly memo?: Uint8Array;
}
/** @internal */
export declare class Deposit {
    readonly data: Omit<AssetDeposit, "asset">;
    readonly asset: Address;
    readonly settlement: DepositAsset;
    constructor(input: Readonly<{
        data: Omit<AssetDeposit, "asset">;
        asset: Address;
        settlement: DepositAsset;
    }>);
    instruction(tree: Address, sender: Address): Promise<Instruction>;
    viewTag(): Bytes32;
}
/** @internal */
export declare function createDeposit(params: DepositParams): Promise<Deposit>;
export type DepositClient = TreeContext & BlockhashProvider & Pick<ChainReader, "getAccount">;
export interface DepositTransactionParams {
    readonly client: DepositClient;
    readonly feePayer: Address;
    readonly depositor?: Address;
    readonly tree?: Address;
    readonly recipient: Address | ShieldedAddress;
    readonly asset?: Address;
    readonly amount: bigint;
    readonly splTokenAccount?: Address;
    readonly splTokenProgram?: Address | null;
    readonly memo?: Uint8Array;
    /**
     * Prepend the instruction that creates the mint's registry entry and vault
     * when the mint has none, paid for by the depositor. Defaults to true and is
     * ignored for SOL. Two first deposits of one mint built concurrently both
     * carry the creation, so the second to land fails.
     */
    readonly createSplInterface?: boolean;
    /** Placed verbatim before every other instruction, in order. */
    readonly setupInstructions?: readonly Instruction[];
}
export declare function buildDepositTransaction(input: DepositTransactionParams, context?: RequestContext): Promise<Transaction>;
