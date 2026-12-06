import { decodeBatch } from "../../interface/decode.js";
import { ViewingKey } from "../../keypair/viewing-key.js";
/** Validates owned derivation buffers without making additional secret copies. */
export function deriveAnswers(value, count, invalid) {
    return decodeBatch(value, count, (entry) => entry instanceof Uint8Array && entry.length === 32 ? entry : undefined, invalid);
}
export function transactionKeyAnswers(value, count, invalid) {
    return decodeBatch(value, count, (entry) => (entry instanceof ViewingKey ? entry : undefined), invalid);
}
/** Malformed entries must not prevent destruction of the valid keys beside them. */
export function destroyTransactionKeys(value) {
    if (!Array.isArray(value))
        return;
    for (const entry of value) {
        if (entry instanceof ViewingKey)
            entry.destroy();
    }
}
/** Wipe every returned byte buffer, including valid entries beside a malformed one. */
export function wipeByteAnswers(value) {
    if (!Array.isArray(value))
        return;
    for (const entry of value) {
        if (entry instanceof Uint8Array)
            entry.fill(0);
    }
}
