import { DepositAsset, TransactWithdrawal, type Address, type Instruction } from "../interface/types.js";
import { WithdrawalTarget } from "../transaction/instructions/transact.js";
/** @internal Derives the depositor's associated token account when none is named. */
export declare function resolveDepositSettlement(input: Readonly<{
    asset: Address;
    depositor?: Address;
    splTokenAccount?: Address;
    splTokenProgram?: Address | null;
}>, missingAccount: () => Error): Promise<DepositAsset>;
/** The proof-side target and the settlement accounts of one public withdrawal. */
export declare function resolveWithdrawalSettlement(recipient: Address, asset: Address, splTokenProgram?: Address | null): Promise<Readonly<{
    target: WithdrawalTarget;
    accounts: TransactWithdrawal;
}>>;
export declare function withdrawalSetupInstructions(input: Readonly<{
    payer: Address;
    recipient: Address;
    asset: Address;
    splTokenProgram?: Address | null;
}>): Promise<readonly Instruction[]>;
