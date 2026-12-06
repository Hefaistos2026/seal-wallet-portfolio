import { getAddressDecoder } from "@solana/kit";
const addressDecoder = getAddressDecoder();
/**
 * Readable without a viewing key. The tag matching the fee payer is the
 * sender's, the rest are recipients'.
 */
export async function fetchTransactionSlots(input, context) {
    const { transactions } = await input.rpc.getShieldedTransactionsBySignature(input.signature, undefined, context);
    // One signature can carry several events. The leaf index picks the right one.
    const event = input.leafIndex === undefined
        ? transactions[0]
        : (transactions.find(({ transaction }) => transaction.outputSlots.some((slot) => slot.outputContext.leafIndex === input.leafIndex)) ?? transactions[0]);
    const ownerTags = new Map();
    const leaves = new Map();
    event?.transaction.outputSlots.forEach((slot, slotIndex) => {
        ownerTags.set(slotIndex, addressDecoder.decode(slot.viewTag));
        leaves.set(slotIndex, slot.outputContext.leafIndex);
    });
    return { ownerTags, leaves };
}
