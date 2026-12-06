import { withProofDataRetry } from "../client/retry.js";
import { SOL_MINT } from "../transaction/asset.js";
import { createMultiTransfer, createSplit, createTransfer, createWithdrawal, } from "./actions.js";
import { wrapWalletError } from "./error.js";
import { authorizePrivateTransaction } from "./private-transaction.js";
import { withdrawalSetupInstructions } from "../flows/settlement.js";
export async function buildTransferTransaction(input, context) {
    try {
        const created = await createTransfer({
            client: input.client,
            wallet: input.wallet,
            payer: input.feePayer,
            recipient: input.recipient,
            asset: input.asset ?? SOL_MINT,
            amount: input.amount,
        }, context);
        return await buildAuthorizedTransaction(input, created.transaction, [], context);
    }
    catch (cause) {
        throw wrapWalletError("WALLET_BUILD_TRANSFER", cause);
    }
}
/**
 * One private transfer of `asset` to several recipients, for example a payment
 * and an application fee. The proof hides every amount and recipient, and the
 * approval handler sees a `multiTransfer` intent listing the payments (a
 * `transfer` intent for a single payment). UTXOs beyond the input count the
 * wider proof allows fail with `WALLET_TOO_MANY_INPUTS`; merge first.
 */
export async function buildMultiTransferTransaction(input, context) {
    try {
        const created = await createMultiTransfer({
            client: input.client,
            wallet: input.wallet,
            payer: input.feePayer,
            payments: input.payments,
            asset: input.asset ?? SOL_MINT,
        }, context);
        return await buildAuthorizedTransaction(input, created.transaction, [], context);
    }
    catch (cause) {
        throw wrapWalletError("WALLET_BUILD_TRANSFER", cause);
    }
}
export async function buildWithdrawalTransaction(input, context) {
    try {
        const asset = input.asset ?? SOL_MINT;
        const setupInstructions = await withdrawalSetupInstructions({
            payer: input.feePayer,
            recipient: input.recipient,
            asset,
            ...(input.splTokenProgram === undefined ? {} : { splTokenProgram: input.splTokenProgram }),
        });
        const created = await createWithdrawal({
            wallet: input.wallet,
            payer: input.feePayer,
            recipient: input.recipient,
            asset,
            amount: input.amount,
            ...(input.splTokenProgram === undefined ? {} : { splTokenProgram: input.splTokenProgram }),
        });
        return await buildAuthorizedTransaction(input, created.transaction, setupInstructions, context);
    }
    catch (cause) {
        throw wrapWalletError("WALLET_BUILD_WITHDRAWAL", cause);
    }
}
export async function buildSplitTransaction(input, context) {
    try {
        const created = createSplit({
            wallet: input.wallet,
            payer: input.feePayer,
            asset: input.asset ?? SOL_MINT,
            parts: input.parts ?? 2,
            ...(input.input === undefined ? {} : { input: input.input }),
        });
        return await buildAuthorizedTransaction(input, created.transaction, [], context);
    }
    catch (cause) {
        throw wrapWalletError("WALLET_BUILD_SPLIT", cause);
    }
}
async function buildAuthorizedTransaction(input, transaction, setupInstructions, context) {
    try {
        const authorized = await authorizePrivateTransaction(transaction, input.wallet, input.keys, setupInstructions, input.approve, context, input.owner !== undefined);
        return await withProofDataRetry(input.client.proofDataSource, (attempt) => input.client.assembleAuthorizedPrivateTransaction({
            authorized,
            feePayer: input.feePayer,
            keys: input.keys,
            ...(input.owner === undefined ? {} : { owner: input.owner }),
        }, attempt), context);
    }
    catch (cause) {
        const reservationId = transaction._reservationId();
        if (reservationId !== undefined)
            input.wallet._releaseReservation(reservationId);
        throw cause;
    }
}
