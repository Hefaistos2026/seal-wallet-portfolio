import { bytesKey } from "../interface/bytes.js";
import {} from "../transaction/wallet/state.js";
/** A built transaction dies with its blockhash on roughly the same clock. */
export const DEFAULT_RESERVATION_TTL_MS = 120000n;
/** @internal */
export function reservedUtxoKeys(wallet) {
    return wallet._reservedUtxoKeys(BigInt(Date.now()));
}
/** @internal */
export function reserveEntries(wallet, entries, lifetime = "lease") {
    return wallet._reserveUtxos({
        utxoHashes: entries.map((entry) => entry.outputContext.hash),
        nowMs: BigInt(Date.now()),
        ttlMs: lifetime === "submission" ? null : DEFAULT_RESERVATION_TTL_MS,
    });
}
/** @internal */
export function extendReservation(wallet, id) {
    wallet._extendReservation({ id, nowMs: BigInt(Date.now()), ttlMs: DEFAULT_RESERVATION_TTL_MS });
}
/** @internal */
export function unreserved(reserved) {
    return (entry) => !reserved.has(bytesKey(entry.outputContext.hash));
}
