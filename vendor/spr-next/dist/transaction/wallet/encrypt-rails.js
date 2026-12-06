import { randomSalt } from "../../keypair/bytes.js";
import { encodeConfidentialSlots } from "../instructions/transact.js";
import { EncryptedScheme, encodeOutputData, encodeSplitBundle, encryptSplit as encryptSplitSlot, } from "../serialization/codecs.js";
/**
 * Every sealing step of a transaction, over the per-transaction key
 * `ShieldedKeys.transactionKeys` returns for its first nullifier. The key is
 * the caller's to destroy once the proof inputs are finalized.
 */
export function encryptConfidentialTransfer(tx, 
// A registry is needed only for outputs without retained Mint metadata.
input) {
    const salt = randomSalt();
    return {
        txViewingPublicKey: tx.publicKey(),
        salt,
        payload: encodeConfidentialSlots(input.outputs, input.assets, tx, salt),
    };
}
export function encryptSplit(tx, input) {
    const salt = randomSalt();
    return {
        txViewingPublicKey: tx.publicKey(),
        salt,
        payload: {
            viewTag: input.viewTag,
            data: encodeOutputData(EncryptedScheme.split, encryptSplitSlot(tx, input.viewingPublicKey, encodeSplitBundle(input.bundle), salt, 0), "encrypted"),
        },
    };
}
