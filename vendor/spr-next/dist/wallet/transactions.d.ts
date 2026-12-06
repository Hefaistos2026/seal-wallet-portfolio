import type { ChainReader, ProofDataSourceContext, TransactionAssembler, WalletKeys } from "../client/ports.js";
import type { TransactOwnerSigner } from "../client/prover/types.js";
import type { Address, Bytes32, RequestContext, Transaction } from "../interface/types.js";
import type { ApprovalHandler } from "../transaction/wallet/intent.js";
import type { Wallet } from "../transaction/wallet/state.js";
import { type TransferDestination } from "./actions.js";
export type PrivateTransactionClient = TransactionAssembler & Pick<ChainReader, "getAccount"> & ProofDataSourceContext;
export interface PrivateTransactionParams {
    readonly client: PrivateTransactionClient;
    readonly wallet: Wallet;
    /** The wallet's privacy roles, in-process (`LocalKeys`) or behind a remote holder. */
    readonly keys: WalletKeys;
    /**
     * Pays the fee. When it is not the shielded owner, the owner's Ed25519 key
     * is a required signer of the built transaction as well, unless `owner`
     * authorizes inside the proof.
     */
    readonly feePayer: Address;
    /**
     * The shielded owner signing inside the proof instead of the transaction,
     * so it does not sign the transaction; a `ShieldedKeypair` or any
     * `TransactOwnerSigner` holding the owner's Ed25519 key.
     */
    readonly owner?: TransactOwnerSigner;
    /** Approves the intent before proving; unattended when absent. */
    readonly approve?: ApprovalHandler;
}
export interface TransferTransactionParams extends PrivateTransactionParams {
    readonly recipient: TransferDestination;
    readonly asset?: Address;
    readonly amount: bigint;
}
/** One payment of a multi-recipient transfer. */
export interface TransferPayment {
    readonly recipient: TransferDestination;
    readonly amount: bigint;
}
export interface MultiTransferTransactionParams extends PrivateTransactionParams {
    /** Each paid as its own private output, in this order; one to fifteen of them. */
    readonly payments: readonly TransferPayment[];
    readonly asset?: Address;
}
export interface WithdrawalTransactionParams extends PrivateTransactionParams {
    readonly recipient: Address;
    readonly asset?: Address;
    readonly amount: bigint;
    readonly splTokenProgram?: Address | null;
}
export interface SplitTransactionParams extends PrivateTransactionParams {
    readonly asset?: Address;
    readonly parts?: number;
    readonly input?: Bytes32;
}
export declare function buildTransferTransaction(input: TransferTransactionParams, context?: RequestContext): Promise<Transaction>;
/**
 * One private transfer of `asset` to several recipients, for example a payment
 * and an application fee. The proof hides every amount and recipient, and the
 * approval handler sees a `multiTransfer` intent listing the payments (a
 * `transfer` intent for a single payment). UTXOs beyond the input count the
 * wider proof allows fail with `WALLET_TOO_MANY_INPUTS`; merge first.
 */
export declare function buildMultiTransferTransaction(input: MultiTransferTransactionParams, context?: RequestContext): Promise<Transaction>;
export declare function buildWithdrawalTransaction(input: WithdrawalTransactionParams, context?: RequestContext): Promise<Transaction>;
export declare function buildSplitTransaction(input: SplitTransactionParams, context?: RequestContext): Promise<Transaction>;
export type { TransferDestination } from "./actions.js";
