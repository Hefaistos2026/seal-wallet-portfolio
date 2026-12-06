import { appendTransactionMessageInstructions, compileTransaction, createTransactionMessage, getCompiledTransactionMessageDecoder, pipe, setTransactionMessageConfig, setTransactionMessageFeePayer, setTransactionMessageLifetimeUsingBlockhash, } from "@solana/kit";
import { ClientError } from "../client/error.js";
import { checkedTransactionSize } from "../interface/transaction-size.js";
import { checkedAddress, checkedComputeUnitLimit, checkedPriorityFee } from "./internal.js";
/**
 * Every account the pool, the registry and a settlement touch fits well under
 * this. A version 1 transaction budgets zero bytes of account data when the
 * field is left out, so it is always sent.
 */
export const LOADED_ACCOUNTS_DATA_SIZE_LIMIT = 64 * 1024 * 1024;
/** @internal One compile path, refused past the version 1 size limit. */
export function compileUnsignedTransaction(options) {
    checkedAddress(options.feePayer, "feePayer");
    checkedComputeUnitLimit(options.computeUnitLimit);
    checkedPriorityFee(options.priorityFeeLamports);
    const instructions = [
        ...(options.setupInstructions ?? []),
        ...options.instructions,
    ];
    let compiled;
    try {
        const message = pipe(createTransactionMessage({ version: 1 }), (tx) => setTransactionMessageFeePayer(options.feePayer, tx), (tx) => setTransactionMessageLifetimeUsingBlockhash(options.lifetime, tx), (tx) => setTransactionMessageConfig({
            computeUnitLimit: options.computeUnitLimit,
            loadedAccountsDataSizeLimit: LOADED_ACCOUNTS_DATA_SIZE_LIMIT,
            ...(options.priorityFeeLamports === undefined
                ? {}
                : { priorityFeeLamports: options.priorityFeeLamports }),
        }, tx), (tx) => appendTransactionMessageInstructions(instructions, tx));
        compiled = compileTransaction(message);
    }
    catch (cause) {
        throw new ClientError("CLIENT_TRANSACTION_ASSEMBLY", { cause });
    }
    return checkedTransactionSize(compiled, options.sizeShape);
}
/** @internal A caller-supplied transaction still has to be version 1. */
export function assertVersion1Transaction(transaction) {
    const compiled = getCompiledTransactionMessageDecoder().decode(transaction.messageBytes);
    if (compiled.version !== 1) {
        throw new ClientError("CLIENT_TRANSACTION_ASSEMBLY");
    }
}
