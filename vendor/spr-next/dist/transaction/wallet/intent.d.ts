import type { Address, Bytes32, TransactInstructionData, TransactWithdrawal } from "../../interface/types.js";
import { ShieldedAddress } from "../../keypair/shielded.js";
import type { PreparedTransfer, WithdrawalTarget } from "../instructions/transact.js";
/** What the user approves, every field is bound into `intentHash`. */
export type TransactionIntent = Readonly<{
    kind: "ringDelegate";
    ringProgramId: Address;
    delegate: Address;
    cosigner?: Address;
    source: ShieldedAddress;
    outputs: readonly Readonly<{
        recipient: ShieldedAddress;
        asset: Address;
        amount: bigint;
    }>[];
}> | Readonly<{
    kind: "transfer";
    asset: Address;
    amount: bigint;
    recipient: ShieldedAddress;
}> | Readonly<{
    kind: "multiTransfer";
    asset: Address;
    /** In output order; at least two, a single payment is a `transfer`. */
    payments: readonly Readonly<{
        recipient: ShieldedAddress;
        amount: bigint;
    }>[];
}> | Readonly<{
    kind: "withdrawal";
    asset: Address;
    amount: bigint;
    recipient: Address;
}> | Readonly<{
    kind: "split";
    asset: Address;
    numOutputs: number;
    perOutputAmount: bigint;
}> | Readonly<{
    kind: "merge";
    asset: Address;
    numInputs: number;
    mergedAmount: bigint;
}> | Readonly<{
    kind: "ringMerge";
    ringProgramId: Address;
    outputTree: Address;
    asset: Address;
    numInputs: number;
    mergedAmount: bigint;
}> | Readonly<{
    kind: "ringTransfer";
    ringProgramId: Address;
    asset: Address;
    amount: bigint;
    recipient: ShieldedAddress;
    boundary: "entry" | "transfer" | "exit";
    /** Default-ring UTXO value the transfer moves into the ring. */
    defaultFunding: bigint;
}> | Readonly<{
    kind: "ringWithdrawal";
    ringProgramId: Address;
    asset: Address;
    amount: bigint;
    recipient: Address;
}> | Readonly<{
    kind: "ringEntry";
    ringProgramId: Address;
    asset: Address;
    amount: bigint;
}> | Readonly<{
    kind: "ringDeposit";
    ringProgramId: Address;
    asset: Address;
    amount: bigint;
    recipient: ShieldedAddress;
}>;
/**
 * An approval handler's receipt, valid only for the intent whose hash it
 * carries. It binds the economic operation, not the compiled message, final
 * signing trusts the assembling client.
 */
export interface IntentApproval {
    readonly intentHash: Bytes32;
}
export interface ApprovalRequest {
    /** The Solana account whose signature will authorize the transaction. */
    readonly solanaPublicKey: Address;
    readonly intent: TransactionIntent;
    readonly summary: string;
}
/**
 * The Ed25519 owner signs directly, while a PDA owner uses the fee payer.
 * @internal
 */
export declare function ownerSolanaAccount(address: ShieldedAddress, feePayer: Address): Address;
/**
 * How a wallet approves an intent before it is proved. The default approves
 * unattended: the signature over the finished transaction is the user's gate,
 * and every builder revalidates the compiled transaction against the intent.
 */
export type ApprovalHandler = (request: ApprovalRequest) => Promise<IntentApproval>;
export declare const approveUnattended: ApprovalHandler;
/** Payments one transfer carries: the widest shape's outputs, less the change output. */
export declare const MAX_TRANSFER_PAYMENTS: number;
/** Domain-separated sha256 over the fields in declaration order, each at a fixed width. */
export declare function intentHash(intent: TransactionIntent): Bytes32;
/** @internal Sol binds the recipient account, spl the recipient token account. */
export declare function withdrawalIntentRecipient(target: WithdrawalTarget): Address;
/** What an approval handler returns after showing the intent to its user. */
export declare function approveIntent(intent: TransactionIntent): IntentApproval;
/** @internal */
export declare function checkIntentApproval(approval: IntentApproval, intent: TransactionIntent, mismatch: (field: string) => Error): void;
/** @internal */
export declare function checkPreparedTransfer(prepared: PreparedTransfer, intent: TransactionIntent, mismatch: (field: string) => Error): void;
/** @internal */
export declare function checkTransactData(data: TransactInstructionData, intent: TransactionIntent, mismatch: (field: string) => Error): void;
/** @internal Structural intents arrive from callers, no field is trusted before it is checked. */
export declare function checkTransactionIntent(intent: TransactionIntent, mismatch: (field: string) => Error): void;
/** @internal The fields the client rebinds to the approved intent before anything is proved. */
export interface AuthorizedIntentView {
    readonly proofInputs: Readonly<{
        inputUtxos: PreparedTransfer["inputs"];
        outputs: PreparedTransfer["outputs"];
        externalData: Readonly<{
            interfaceTransfers: PreparedTransfer["interfaceTransfers"];
        }>;
    }>;
    readonly intent: TransactionIntent;
    readonly withdrawal?: TransactWithdrawal | undefined;
    readonly senderOutputCount: number;
    readonly owner: ShieldedAddress;
}
/** @internal A forged or drifted authorization must fail here, never reach the prover. */
export declare function checkAuthorizedBinding(authorized: AuthorizedIntentView, mismatch: (field: string) => Error): void;
