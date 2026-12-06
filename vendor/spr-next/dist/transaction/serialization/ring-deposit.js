import { Reader, encodeBase58 } from "../../interface/internal.js";
export function decodeRingDepositOutput(body) {
    const reader = new Reader(body);
    const ownerUtxoHash = reader.bytes(32, "ownerUtxoHash");
    const asset = encodeBase58(reader.bytes(32, "asset"));
    const amount = reader.u64("amount");
    const dataHash = reader.option("dataHash", (input) => input.bytes(32, "dataHash"));
    const ringProgramId = encodeBase58(reader.bytes(32, "ringProgramId"));
    const ringDataHash = reader.bytes(32, "ringDataHash");
    const txViewingPublicKey = reader.bytes(33, "txViewingPublicKey");
    const salt = reader.bytes(16, "salt");
    const ciphertext = reader.bytes(reader.u32("ciphertext.length"), "ciphertext");
    reader.done();
    return Object.freeze({
        ownerUtxoHash,
        asset,
        amount,
        ...(dataHash === undefined ? {} : { dataHash }),
        ringProgramId,
        ringDataHash,
        encrypted: Object.freeze({ txViewingPublicKey, salt, ciphertext }),
    });
}
