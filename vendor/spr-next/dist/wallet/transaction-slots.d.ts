import type { IndexerReader } from "../client/ports.js";
import type { Address, RequestContext, Signature } from "../interface/types.js";
type SignatureReader = Pick<IndexerReader, "getShieldedTransactionsBySignature">;
export interface TransactionSlots {
    /** Owner tag by output slot index. */
    readonly ownerTags: ReadonlyMap<number, Address>;
    /** Tree leaf by output slot index, which ties a slot to a wallet's UTXO. */
    readonly leaves: ReadonlyMap<number, bigint>;
}
/**
 * Readable without a viewing key. The tag matching the fee payer is the
 * sender's, the rest are recipients'.
 */
export declare function fetchTransactionSlots(input: Readonly<{
    rpc: SignatureReader;
    signature: Signature;
    leafIndex?: bigint;
}>, context?: RequestContext): Promise<TransactionSlots>;
export {};
