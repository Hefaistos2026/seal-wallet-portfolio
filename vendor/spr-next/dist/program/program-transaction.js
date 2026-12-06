import { bytesToBigInt, equalBytes } from "../interface/bytes.js";
import { wireDecoder } from "../interface/decode.js";
import { BN254_SCALAR_ORDER } from "../hasher/index.js";
import { splInterfaceWithBump, treeAddress } from "../interface/pda/index.js";
import { randomBytes } from "../keypair/bytes.js";
import { SHIELDED_PUBLIC_KEY_LENGTH } from "../keypair/constants.js";
import { ShieldedPublicKey } from "../keypair/public-key.js";
import { SHIELDED_ADDRESS_LENGTH, ShieldedAddress, } from "../keypair/shielded.js";
import { AssetRegistry, Mint } from "../transaction/asset.js";
import { Data } from "../transaction/data.js";
import { TransactionError } from "../transaction/error.js";
import { SppProofInputs, createExternalData, dummyCiphertextLength, } from "../transaction/instructions/transact.js";
import { U64_MAX, checked, copy, decodeAddress } from "../transaction/internal.js";
import { ProofInputUtxo, Utxo, checkedTreeId, createProofOutput, } from "../transaction/utxo.js";
import { encryptConfidentialTransfer } from "../transaction/wallet/encrypt-rails.js";
const FINALIZED_KEYS = [
    "inputUtxos",
    "outputUtxos",
    "outputHashes",
    "ownerTags",
    "interfaceTransfers",
    "firstNullifier",
    "blindingSeed",
    "privateTxBlinding",
    "paddingIndependentPrivateTxHash",
    "outputTreeId",
    "payer",
    "sender",
];
const INPUT_KEYS = [
    "utxo",
    "nullifierPubkey",
    "utxoHash",
    "nullifier",
    "dataHash",
    "ringDataHash",
    "treeId",
    "leafIndex",
    "cacheSlot",
    "address",
    "compact",
];
const UTXO_KEYS = ["owner", "asset", "amount", "blinding", "ringProgramId", "data"];
const OUTPUT_KEYS = [
    "asset",
    "amount",
    "blinding",
    "ringProgramId",
    "ringDataHash",
    "dataHash",
    "ownerAddress",
    "ownerTag",
    "data",
    "cacheSlot",
    "compact",
];
const invalid = (field) => new TransactionError("TRANSACTION_DESERIALIZE", { field });
const decoder = wireDecoder(invalid);
/**
 * Binds a generated `<name>Transaction` function to a snapshot of the trusted
 * registry. Input types are inferred from the generated function; each call
 * validates its wasm result and returns an SDK transaction ready for encryption.
 * Bind again after registering additional assets.
 *
 * @experimental
 */
export function bindProgramTransaction(build, config) {
    if (typeof build !== "function")
        throw invalid("build");
    if (typeof config !== "object" || config === null || !(config.assets instanceof AssetRegistry))
        throw invalid("assets");
    const assets = config.assets.clone();
    return async (inputs, sender, payer) => {
        const expectedSender = shieldedAddress(sender, "sender").toBytes();
        const expectedPayer = decoder.address(payer, "payer");
        let raw;
        try {
            raw = await build(inputs, copy(expectedSender), expectedPayer);
        }
        catch (cause) {
            throw new TransactionError("TRANSACTION_PROGRAM_BUILD", undefined, cause);
        }
        const result = exactRecord(raw, "programTransaction", [
            "finalizedTx",
            "proofInputs",
            "publicHash",
        ]);
        const publicHash = fixedBytes(result["publicHash"], 32, "publicHash");
        if (bytesToBigInt(publicHash) >= BN254_SCALAR_ORDER)
            throw invalid("publicHash");
        const fields = decoder.record(result["proofInputs"], "proofInputs");
        if (Object.keys(fields).length === 0)
            throw invalid("proofInputs");
        const proofInputs = Object.freeze(Object.fromEntries(Object.entries(fields).map(([name, value]) => {
            const scalar = decoder.string(value, `proofInputs.${name}`);
            if (!/^(0|[1-9][0-9]*)$/u.test(scalar) || BigInt(scalar) >= BN254_SCALAR_ORDER)
                throw invalid(`proofInputs.${name}`);
            return [name, scalar];
        })));
        if (proofInputs["public_hash"] !== bytesToBigInt(publicHash).toString())
            throw new TransactionError("TRANSACTION_PROGRAM_PUBLIC_HASH_MISMATCH");
        const transaction = await decodeProgramTransaction(result["finalizedTx"], assets);
        if (transaction.payer !== expectedPayer)
            throw new TransactionError("TRANSACTION_PROGRAM_PAYER_MISMATCH");
        if (!equalBytes(transaction.sender.toBytes(), expectedSender))
            throw new TransactionError("TRANSACTION_PROGRAM_SENDER_MISMATCH");
        return Object.freeze({ proofInputs, publicHash, transaction });
    };
}
/** @experimental */
export async function decodeProgramTransaction(value, assets) {
    const entry = exactRecord(value, "finalizedTx", FINALIZED_KEYS);
    const payer = decoder.address(entry["payer"], "payer");
    const sender = shieldedAddress(entry["sender"], "sender");
    const inputs = list(entry["inputUtxos"], "inputUtxos", (item, path) => proofInput(item, path, assets));
    const outputs = list(entry["outputUtxos"], "outputUtxos", (item, path) => proofOutput(item, path, assets));
    const outputHashes = list(entry["outputHashes"], "outputHashes", (item, path) => fixedBytes(item, 32, path));
    const tags = list(entry["ownerTags"], "ownerTags", resolvedOwnerTag);
    const interfaceTransfers = await Promise.all(list(entry["interfaceTransfers"], "interfaceTransfers", settlementTransfer));
    const firstNullifier = fixedBytes(entry["firstNullifier"], 32, "firstNullifier");
    const blindingSeed = fixedBytes(entry["blindingSeed"], 32, "blindingSeed");
    const privateTxBlinding = fixedBytes(entry["privateTxBlinding"], 32, "privateTxBlinding");
    const paddingIndependentPrivateTxHash = fixedBytes(entry["paddingIndependentPrivateTxHash"], 32, "paddingIndependentPrivateTxHash");
    const outputTreeId = treeId(entry["outputTreeId"], "outputTreeId");
    const first = inputs[0];
    if (first === undefined)
        throw new TransactionError("TRANSACTION_NO_INPUTS");
    if (!equalBytes(first.nullifier(), firstNullifier)) {
        throw new TransactionError("TRANSACTION_FIRST_NULLIFIER_MISMATCH");
    }
    if (outputHashes.length !== outputs.length) {
        throw new TransactionError("TRANSACTION_OUTPUT_HASH_COUNT_MISMATCH", {
            got: outputHashes.length,
            expected: outputs.length,
        });
    }
    outputs.forEach((output, slotIndex) => {
        const utxoHash = outputHashes[slotIndex];
        if (utxoHash === undefined || !equalBytes(output.hash(outputTreeId), utxoHash)) {
            throw new TransactionError("TRANSACTION_OUTPUT_HASH_MISMATCH", { slotIndex });
        }
    });
    checkOwnerTags(outputs, tags, payer);
    const ownerTags = Object.freeze(tags.map((entry) => entry.tag));
    const resolvedOwnerTags = Object.freeze(tags.map((entry) => entry.resolved));
    const frozenInputs = Object.freeze(inputs);
    const frozenOutputs = Object.freeze(outputs);
    const frozenHashes = Object.freeze(outputHashes);
    const frozenTransfers = Object.freeze(interfaceTransfers);
    const encrypt = (tx, options) => {
        const encrypted = encryptConfidentialTransfer(tx, { outputs: frozenOutputs });
        // A dummy is never encrypted: it carries a length-matched random ciphertext
        // under the participant tag it was padded with, like Rust `encrypt_with_viewing_key`.
        const dummyLength = frozenOutputs.some((output) => output.isDummy())
            ? dummyCiphertextLength(encrypted.salt)
            : 0;
        return createExternalData({
            ...(options?.expiryUnixTs === undefined ? {} : { expiryUnixTs: options.expiryUnixTs }),
            txViewingPublicKey: encrypted.txViewingPublicKey,
            salt: encrypted.salt,
            interfaceTransfers: frozenTransfers,
            outputs: tags.flatMap((entry, slotIndex) => {
                if (frozenOutputs[slotIndex]?.isCompact())
                    return [];
                const output = frozenOutputs[slotIndex];
                const slot = encrypted.payload[slotIndex];
                const data = output?.isDummy() ? randomBytes(dummyLength) : slot?.data;
                if (data === undefined ||
                    (slot !== undefined && !equalBytes(slot.viewTag, entry.resolved))) {
                    throw new TransactionError("TRANSACTION_OWNER_TAG_MISMATCH", { slotIndex });
                }
                const utxoHash = frozenHashes[slotIndex];
                if (utxoHash === undefined) {
                    throw new TransactionError("TRANSACTION_OUTPUT_HASH_COUNT_MISMATCH", { slotIndex });
                }
                return [{ utxoHash, ownerTag: entry.tag, data }];
            }),
            resolvedOwnerTags: resolvedOwnerTags.filter((_, slotIndex) => !frozenOutputs[slotIndex]?.isCompact()),
            messages: [],
        });
    };
    return Object.freeze({
        sender,
        payer,
        inputs: frozenInputs,
        outputs: frozenOutputs,
        outputHashes: frozenHashes,
        ownerTags,
        resolvedOwnerTags,
        interfaceTransfers: frozenTransfers,
        firstNullifier,
        outputTreeId,
        blindingSeed,
        privateTxBlinding,
        paddingIndependentPrivateTxHash,
        encrypt,
        encryptWithKeys(keys, options) {
            if (!keys.publicKey().equals(sender.viewingPublicKey)) {
                throw new TransactionError("TRANSACTION_KEYS_IDENTITY_MISMATCH");
            }
            const tx = keys.transactionViewingKey(firstNullifier);
            try {
                return new SppProofInputs({
                    payer,
                    inputUtxos: frozenInputs,
                    outputs: frozenOutputs,
                    externalData: encrypt(tx, options),
                    blindingSeed,
                    outputTreeId,
                });
            }
            finally {
                tx.destroy();
            }
        },
    });
}
/** @experimental */
export function toProgramWalletUtxo(utxo, input) {
    if (!(utxo.utxo instanceof Utxo)) {
        throw new TransactionError("TRANSACTION_DESERIALIZE", { field: "utxo" });
    }
    const treeId = checkedTreeId(input.treeId);
    if (treeAddress(treeId) !== utxo.outputContext.tree) {
        throw new TransactionError("TRANSACTION_INPUT_TREE_MISMATCH", { treeId });
    }
    const nullifierPublicKey = checked(input.nullifierPublicKey, 32, "nullifier public key");
    const utxoHash = checked(utxo.outputContext.hash, 32, "UTXO hash");
    if (!equalBytes(utxo.utxo.hash(nullifierPublicKey, treeId, utxo.dataHash, utxo.ringDataHash), utxoHash)) {
        throw new TransactionError("TRANSACTION_INPUT_OWNER_MISMATCH", { reason: "utxoHash" });
    }
    const leafIndex = utxo.outputContext.leafIndex;
    if (typeof leafIndex !== "bigint" || leafIndex < 0n || leafIndex > U64_MAX) {
        throw new TransactionError("TRANSACTION_INVALID_POSITION", { position: String(leafIndex) });
    }
    return Object.freeze({
        utxo: Object.freeze({
            owner: utxo.utxo.owner.toBytes(),
            asset: Object.freeze({
                asset: utxo.utxo.asset,
                assetId: input.assets.assetId(utxo.utxo.asset),
            }),
            amount: utxo.utxo.amount,
            blinding: copy(utxo.utxo.blinding),
            ...(utxo.utxo.ringProgramId === undefined ? {} : { ringProgramId: utxo.utxo.ringProgramId }),
            data: Object.freeze({ records: [...utxo.utxo.data.records()] }),
        }),
        nullifierPubkey: nullifierPublicKey,
        utxoHash,
        nullifier: checked(utxo.nullifier, 32, "nullifier"),
        ...(utxo.dataHash === undefined
            ? {}
            : { dataHash: checked(utxo.dataHash, 32, "data hash") }),
        ...(utxo.ringDataHash === undefined
            ? {}
            : { ringDataHash: checked(utxo.ringDataHash, 32, "ring data hash") }),
        treeId,
        leafIndex,
    });
}
function checkOwnerTags(outputs, tags, payer) {
    if (tags.length !== outputs.length) {
        throw new TransactionError("TRANSACTION_OWNER_TAG_COUNT_MISMATCH", {
            got: tags.length,
            expected: outputs.length,
        });
    }
    const payerBytes = decodeAddress(payer);
    outputs.forEach((output, slotIndex) => {
        const entry = tags[slotIndex];
        if (entry === undefined) {
            throw new TransactionError("TRANSACTION_OWNER_TAG_COUNT_MISMATCH", { slotIndex });
        }
        // A dummy publishes the participant tag it was padded with.
        const viewTag = output.isCompact()
            ? new Uint8Array(32)
            : (output.ownerAddress?.confidentialViewTag() ?? output.ownerTag);
        if (viewTag === undefined || !equalBytes(entry.resolved, viewTag)) {
            throw new TransactionError("TRANSACTION_OWNER_TAG_MISMATCH", {
                slotIndex,
                reason: "viewTag",
            });
        }
        if (entry.tag.kind === "inline" && !equalBytes(entry.tag.value, entry.resolved)) {
            throw new TransactionError("TRANSACTION_OWNER_TAG_MISMATCH", {
                slotIndex,
                reason: "inline",
            });
        }
        if (entry.tag.kind === "account" &&
            (entry.tag.index !== 0 || !equalBytes(entry.resolved, payerBytes))) {
            throw new TransactionError("TRANSACTION_OWNER_TAG_MISMATCH", {
                slotIndex,
                reason: "account",
            });
        }
    });
}
function proofInput(value, path, assets) {
    const entry = exactRecord(value, path, INPUT_KEYS);
    const utxoHash = fixedBytes(entry["utxoHash"], 32, `${path}.utxoHash`);
    const leafIndex = u64(entry["leafIndex"], `${path}.leafIndex`);
    const address = entry["address"] === undefined ? false : decoder.boolean(entry["address"], `${path}.address`);
    if (address && leafIndex !== 0n) {
        throw new TransactionError("TRANSACTION_ADDRESS_INPUT_NONEMPTY_FIELD", { field: "leaf_index" });
    }
    const input = new ProofInputUtxo({
        utxo: utxoValue(entry["utxo"], `${path}.utxo`, assets),
        address,
        ...optional(entry, "compact", path, (item, field) => ({
            compact: decoder.boolean(item, field),
        })),
        nullifierPublicKey: fixedBytes(entry["nullifierPubkey"], 32, `${path}.nullifierPubkey`),
        nullifier: fixedBytes(entry["nullifier"], 32, `${path}.nullifier`),
        treeId: treeId(entry["treeId"], `${path}.treeId`),
        ...optional(entry, "dataHash", path, (item, field) => ({
            dataHash: fixedBytes(item, 32, field),
        })),
        ...optional(entry, "ringDataHash", path, (item, field) => ({
            ringDataHash: fixedBytes(item, 32, field),
        })),
        ...optional(entry, "cacheSlot", path, (item, field) => ({ cacheSlot: u8(item, field) })),
    });
    if (!equalBytes(input.hash(), utxoHash)) {
        throw new TransactionError("TRANSACTION_INPUT_HASH_MISMATCH", { field: path });
    }
    return input;
}
function utxoValue(value, path, assets) {
    const entry = exactRecord(value, path, UTXO_KEYS);
    const asset = mint(entry["asset"], `${path}.asset`, assets);
    return new Utxo({
        owner: publicKey(entry["owner"], `${path}.owner`),
        asset: asset.asset,
        mint: asset,
        amount: u64(entry["amount"], `${path}.amount`),
        blinding: fixedBytes(entry["blinding"], 32, `${path}.blinding`),
        data: data(entry["data"], `${path}.data`),
        ...optional(entry, "ringProgramId", path, (item, field) => ({
            ringProgramId: decoder.address(item, field),
        })),
    });
}
function proofOutput(value, path, assets) {
    const entry = exactRecord(value, path, OUTPUT_KEYS);
    if (entry["compact"] === true && entry["ownerAddress"] !== undefined)
        throw invalid(`${path}.compact`);
    const asset = mint(entry["asset"], `${path}.asset`, assets);
    return createProofOutput({
        asset: asset.asset,
        mint: asset,
        amount: u64(entry["amount"], `${path}.amount`),
        blinding: fixedBytes(entry["blinding"], 32, `${path}.blinding`),
        data: data(entry["data"], `${path}.data`),
        ...optional(entry, "ringProgramId", path, (item, field) => ({
            ringProgramId: decoder.address(item, field),
        })),
        ...optional(entry, "ringDataHash", path, (item, field) => ({
            ringDataHash: fixedBytes(item, 32, field),
        })),
        ...optional(entry, "dataHash", path, (item, field) => ({
            dataHash: fixedBytes(item, 32, field),
        })),
        ...optional(entry, "compact", path, (item, field) => ({
            compact: decoder.boolean(item, field),
        })),
        ...optional(entry, "ownerAddress", path, (item, field) => ({
            ownerAddress: shieldedAddress(item, field),
        })),
        ...optional(entry, "ownerTag", path, (item, field) => ({
            ownerTag: fixedBytes(item, 32, field),
        })),
        ...optional(entry, "cacheSlot", path, (item, field) => ({ cacheSlot: u8(item, field) })),
    });
}
function resolvedOwnerTag(value, path) {
    const entry = exactRecord(value, path, ["tag", "resolved"]);
    return Object.freeze({
        tag: ownerTag(entry["tag"], `${path}.tag`),
        resolved: fixedBytes(entry["resolved"], 32, `${path}.resolved`),
    });
}
function ownerTag(value, path) {
    const entry = decoder.record(value, path);
    const kind = entry["kind"];
    if (kind === "inline") {
        exactKeys(entry, path, ["kind", "value"]);
        return Object.freeze({
            kind,
            value: fixedBytes(entry["value"], 32, `${path}.value`),
        });
    }
    if (kind === "account") {
        exactKeys(entry, path, ["kind", "index"]);
        return Object.freeze({ kind, index: u8(entry["index"], `${path}.index`) });
    }
    throw new TransactionError("TRANSACTION_BAD_DISCRIMINATOR", { field: `${path}.kind` });
}
async function settlementTransfer(value, path) {
    const entry = decoder.record(value, path);
    const kind = entry["kind"];
    if (kind === "sol") {
        exactKeys(entry, path, ["kind", "isDeposit", "amount", "userSolAccount"]);
        return Object.freeze({
            kind,
            isDeposit: decoder.boolean(entry["isDeposit"], `${path}.isDeposit`),
            amount: u64(entry["amount"], `${path}.amount`),
            userSolAccount: decoder.address(entry["userSolAccount"], `${path}.userSolAccount`),
        });
    }
    if (kind === "spl") {
        exactKeys(entry, path, ["kind", "mint", "isDeposit", "amount", "userSplToken"]);
        const mintAddress = decoder.address(entry["mint"], `${path}.mint`);
        const isDeposit = decoder.boolean(entry["isDeposit"], `${path}.isDeposit`);
        const amount = u64(entry["amount"], `${path}.amount`);
        const tokenAccount = decoder.address(entry["userSplToken"], `${path}.userSplToken`);
        const [, splInterfaceBump] = await splInterfaceWithBump(mintAddress);
        return Object.freeze({
            kind,
            mint: mintAddress,
            isDeposit,
            amount,
            tokenAccount,
            splInterfaceBump,
        });
    }
    throw new TransactionError("TRANSACTION_BAD_DISCRIMINATOR", { field: `${path}.kind` });
}
function mint(value, path, assets) {
    const entry = exactRecord(value, path, ["asset", "assetId"]);
    const asset = decoder.address(entry["asset"], `${path}.asset`);
    const assetId = u64(entry["assetId"], `${path}.assetId`);
    if (assets.resolve(assetId) !== asset) {
        throw new TransactionError("TRANSACTION_MINT_MISMATCH", {
            field: path,
            assetId: String(assetId),
            mint: asset,
        });
    }
    return Mint.fromRegistry(assets, asset);
}
function data(value, path) {
    if (value === undefined)
        return new Data();
    const entry = exactRecord(value, path, ["records"]);
    return new Data(list(entry["records"], `${path}.records`, dataRecord));
}
function dataRecord(value, path) {
    const entry = exactRecord(value, path, ["kind", "bytes"]);
    const kind = entry["kind"];
    if (kind !== "ringData" && kind !== "utxoData" && kind !== "memo") {
        throw new TransactionError("TRANSACTION_BAD_DISCRIMINATOR", { field: `${path}.kind` });
    }
    const bytes = entry["bytes"];
    if (!(bytes instanceof Uint8Array))
        throw invalid(`${path}.bytes`);
    return Object.freeze({ kind, bytes: new Uint8Array(bytes) });
}
function shieldedAddress(value, path) {
    const bytes = fixedBytes(value, SHIELDED_ADDRESS_LENGTH, path);
    return inKeypairCategory(path, () => ShieldedAddress.fromBytes(bytes));
}
function publicKey(value, path) {
    const bytes = fixedBytes(value, SHIELDED_PUBLIC_KEY_LENGTH, path);
    if (bytes.every((byte) => byte === 0))
        return ShieldedPublicKey.zeroed();
    return inKeypairCategory(path, () => ShieldedPublicKey.fromBytes(bytes));
}
function inKeypairCategory(path, run) {
    try {
        return run();
    }
    catch (cause) {
        if (cause instanceof TransactionError)
            throw cause;
        throw new TransactionError("TRANSACTION_KEYPAIR", { field: path }, cause);
    }
}
function list(value, path, decode) {
    const items = decoder.list(value, path);
    return Array.from(items, (item, index) => decode(item, `${path}[${String(index)}]`));
}
function optional(entry, key, path, decode) {
    const item = entry[key];
    return item === undefined ? {} : decode(item, `${path}.${key}`);
}
function exactRecord(value, path, keys) {
    const entry = decoder.record(value, path);
    exactKeys(entry, path, keys);
    return entry;
}
function exactKeys(entry, path, keys) {
    for (const key of Object.keys(entry)) {
        if (!keys.includes(key))
            throw invalid(`${path}.${key}`);
    }
}
function fixedBytes(value, length, path) {
    if (!(value instanceof Uint8Array))
        throw invalid(path);
    return checked(value, length, path);
}
function u64(value, path) {
    if (typeof value !== "bigint")
        throw invalid(path);
    if (value < 0n || value > U64_MAX) {
        throw new TransactionError("TRANSACTION_INVALID_INTEGER", { field: path, bits: 64 });
    }
    return value;
}
function u8(value, path) {
    if (typeof value !== "number")
        throw invalid(path);
    if (!Number.isInteger(value) || value < 0 || value > 0xff) {
        throw new TransactionError("TRANSACTION_INVALID_INTEGER", { field: path, bits: 8 });
    }
    return value;
}
function treeId(value, path) {
    if (typeof value !== "number")
        throw invalid(path);
    return checkedTreeId(value);
}
