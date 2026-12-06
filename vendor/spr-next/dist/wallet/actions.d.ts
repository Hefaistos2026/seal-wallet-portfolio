import type { ChainReader } from "../client/ports.js";
import { type Address, type Bytes32, type RequestContext, TransactWithdrawal } from "../interface/types.js";
import { ShieldedAddress } from "../keypair/shielded.js";
import { WithdrawalTarget } from "../transaction/instructions/transact.js";
import { type Wallet, type WalletUtxo } from "../transaction/wallet/state.js";
import { resolveWithdrawalSettlement } from "../flows/settlement.js";
export { resolveWithdrawalSettlement as resolveWithdrawal };
interface UnsignedSpendInput {
    readonly entry: WalletUtxo;
}
type PrivateAction = Readonly<{
    kind: "transfer";
    asset: Address;
    /** One output each, in order. */
    payments: readonly Readonly<{
        recipient: ShieldedAddress;
        amount: bigint;
    }>[];
}> | Readonly<{
    kind: "withdrawal";
    asset: Address;
    amount: bigint;
    target: WithdrawalTarget;
}> | Readonly<{
    kind: "split";
    asset: Address;
    numOutputs: number;
    perOutputAmount: bigint;
}>;
export declare class UnsignedPrivateTransaction {
    #private;
    constructor(input: Readonly<{
        payer: Address;
        tree: Address;
        inputs: readonly UnsignedSpendInput[];
        action: PrivateAction;
        withdrawal?: TransactWithdrawal;
        summary: string;
        reservationId?: string;
    }>);
    payer(): Address;
    tree(): Address;
    inputCount(): number;
    /** @internal */
    _inputs(): readonly UnsignedSpendInput[];
    /** @internal */
    _action(): PrivateAction;
    /** @internal */
    _withdrawal(): TransactWithdrawal | undefined;
    /** @internal */
    _summary(): string;
    /** @internal */
    _reservationId(): string | undefined;
}
export interface TransferParams {
    readonly client?: Pick<ChainReader, "getAccount">;
    readonly wallet: Wallet;
    readonly payer: Address;
    readonly recipient: TransferDestination;
    readonly asset: Address;
    readonly amount: bigint;
}
export type TransferDestination = Address | ShieldedAddress;
export interface WithdrawalParams {
    readonly wallet: Wallet;
    readonly payer: Address;
    readonly recipient: Address;
    readonly asset: Address;
    readonly amount: bigint;
    readonly splTokenProgram?: Address | null;
}
export type TransferRecipient = Readonly<{
    kind: "shielded";
    address: ShieldedAddress;
    viewTag: Bytes32;
}> | Readonly<{
    kind: "registered";
    owner: Address;
    address: ShieldedAddress;
    viewTag: Bytes32;
}>;
export interface CreatedTransfer {
    readonly transaction: UnsignedPrivateTransaction;
    readonly recipient: TransferRecipient;
}
export interface MultiTransferParams {
    readonly client?: Pick<ChainReader, "getAccount">;
    readonly wallet: Wallet;
    readonly payer: Address;
    readonly asset: Address;
    readonly payments: readonly Readonly<{
        recipient: TransferDestination;
        amount: bigint;
    }>[];
}
export interface CreatedMultiTransfer {
    readonly transaction: UnsignedPrivateTransaction;
    /** In payment order. */
    readonly recipients: readonly TransferRecipient[];
}
export interface CreatedWithdrawal {
    readonly transaction: UnsignedPrivateTransaction;
    readonly withdrawal: TransactWithdrawal;
}
export interface SplitParams {
    readonly wallet: Wallet;
    readonly payer: Address;
    readonly asset: Address;
    readonly parts: number;
    readonly input?: Bytes32;
}
export interface CreatedSplit {
    readonly transaction: UnsignedPrivateTransaction;
    readonly numOutputs: number;
    readonly perOutputAmount: bigint;
}
export declare function createWithdrawal(params: WithdrawalParams): Promise<CreatedWithdrawal>;
export declare function createTransfer(params: TransferParams, context?: RequestContext): Promise<CreatedTransfer>;
/** A transfer of one asset to several recipients, each paid as its own private output in order. */
export declare function createMultiTransfer(params: MultiTransferParams, context?: RequestContext): Promise<CreatedMultiTransfer>;
export declare function createSplit(params: SplitParams): CreatedSplit;
