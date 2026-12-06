import { getBase64Decoder } from "@solana/kit";
import { bytesKey } from "../../interface/bytes.js";
import { wireDecoder } from "../../interface/decode.js";
import { ShieldedPublicKey } from "../../keypair/public-key.js";
import { X25519PublicKey } from "../../keypair/x25519.js";
import { ShieldedAddress } from "../../keypair/shielded.js";
import { Data } from "../data.js";
import { TransactionError } from "../error.js";
import { Utxo } from "../utxo.js";
import { AssetRegistry, SOL_ASSET_ID } from "../asset.js";
import { Wallet, } from "./state.js";
const encodeBase64 = getBase64Decoder();
const U64_MAX = 0xffffffffffffffffn;
const I64_MIN = -(1n << 63n);
const I64_MAX = (1n << 63n) - 1n;
export function serializeWallet(wallet) {
    if (!(wallet instanceof Wallet))
        fail("wallet");
    const state = wallet._state();
    const snapshot = {
        version: 5,
        identity: {
            signingPublicKey: encode(wallet.identity.signingPublicKey.toBytes()),
            nullifierPublicKey: encode(wallet.identity.nullifierPublicKey),
            viewingPublicKey: encode(wallet.identity.viewingPublicKey.toBytes()),
        },
        assets: wallet.registry
            .entries()
            .filter(([assetId]) => assetId !== SOL_ASSET_ID)
            .map(([assetId, mint]) => Object.freeze({ assetId: assetId.toString(), mint })),
        viewingKeyHistory: state.viewingKeyHistory.map(serializeViewingKeyEntry),
        utxos: state.utxos.map(serializeUtxo),
        transactions: state.transactions.map(serializeTransaction),
        nullifiers: [...state.nullifiers].sort().map((value) => encode(unhex(value))),
        lastSynced: wallet.lastSynced.toString(),
        syncCheckpoints: {
            transactions: serializeCheckpoints(wallet, "transactions"),
            proofless: serializeCheckpoints(wallet, "proofless"),
            nullifiers: serializeCheckpoints(wallet, "nullifiers"),
        },
        pendingSubmissions: wallet.pendingSubmissions().map((pending) => ({
            id: pending.id,
            intentHash: encode(pending.intentHash),
            noteHashes: pending.utxoHashes.map(encode),
            attempts: pending.attempts,
            signature: pending.signature,
            lastValidBlockHeight: pending.lastValidBlockHeight.toString(),
        })),
        reservations: wallet
            ._reservationEntries()
            .map((reservation) => ({
            id: reservation.id,
            noteHashes: reservation.utxoHashes.map(encode),
            expiresAtMs: reservation.expiresAtMs?.toString() ?? null,
        }))
            .sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0)),
    };
    return JSON.stringify(snapshot);
}
function serializeCheckpoints(wallet, stream) {
    return wallet
        ._checkpointEntries(stream)
        .map(([key, slot]) => Object.freeze({ key, slot: slot.toString() }))
        .sort((left, right) => (left.key < right.key ? -1 : left.key > right.key ? 1 : 0));
}
export function deserializeWallet(serialized) {
    try {
        if (typeof serialized !== "string")
            fail("serialized");
        return hydrate(JSON.parse(serialized));
    }
    catch (cause) {
        if (cause instanceof TransactionError)
            throw cause;
        throw new TransactionError("TRANSACTION_DESERIALIZE", { field: "wallet" }, cause);
    }
}
function hydrate(value) {
    const snapshot = record(value, "wallet");
    const version = snapshot["version"];
    if (version !== 2 && version !== 3 && version !== 4 && version !== 5)
        fail("version");
    const identityValue = record(snapshot["identity"], "identity");
    const identity = ShieldedAddress.fromPublicKeys(ShieldedPublicKey.fromBytes(bytes(identityValue["signingPublicKey"], 34, "identity.signingPublicKey")), bytes(identityValue["nullifierPublicKey"], 32, "identity.nullifierPublicKey"), X25519PublicKey.fromBytes(bytes(identityValue["viewingPublicKey"], 33, "identity.viewingPublicKey")));
    const registry = new AssetRegistry(array(snapshot["assets"], "assets").map((entry, index) => {
        const item = record(entry, `assets[${String(index)}]`);
        return [
            unsigned(item["assetId"], `assets[${String(index)}].assetId`),
            address(item["mint"], `assets[${String(index)}].mint`),
        ];
    }));
    const viewingKeyHistory = array(snapshot["viewingKeyHistory"], "viewingKeyHistory").map(deserializeViewingKeyEntry);
    if (!viewingKeyHistory.some((entry) => encode(entry.viewingPublicKey.toBytes()) === encode(identity.viewingPublicKey.toBytes()))) {
        fail("viewingKeyHistory");
    }
    const decodedUtxos = array(snapshot["utxos"], "utxos").map(deserializeUtxo);
    const expectedOwner = encode(identity.signingPublicKey.toBytes());
    if (decodedUtxos.some((entry) => encode(entry.utxo.owner.toBytes()) !== expectedOwner)) {
        fail("utxos.owner");
    }
    const transactions = array(snapshot["transactions"], "transactions").map(deserializeTransaction);
    const nullifiers = new Set(array(snapshot["nullifiers"], "nullifiers").map((value, index) => bytesKey(bytes(value, 32, `nullifiers[${String(index)}]`))));
    const utxos = decodedUtxos.map((entry) => entry.spent || !nullifiers.has(bytesKey(entry.nullifier))
        ? entry
        : Object.freeze({ ...entry, spent: true }));
    const wallet = new Wallet({ identity, registry });
    wallet._replace({
        utxos,
        transactions,
        nullifiers,
        viewingKeyHistory,
        lastSynced: signed(snapshot["lastSynced"], "lastSynced"),
    });
    // Versions before 5 predate slot checkpoints, their first sync rescans
    // history once.
    if (version === 5) {
        hydrateCheckpoints(wallet, snapshot["syncCheckpoints"]);
        wallet._forgetNullifierCheckpoints(nullifiers);
    }
    if (version >= 3 && snapshot["reservations"] !== undefined) {
        hydrateReservations(wallet, snapshot["reservations"], version);
    }
    if (version >= 4) {
        const seen = new Set();
        for (const [index, entry] of array(snapshot["pendingSubmissions"], "pendingSubmissions").entries()) {
            const path = `pendingSubmissions[${String(index)}]`;
            const item = record(entry, path);
            const id = item["id"];
            if (typeof id !== "string" || !/^[0-9a-f]{32}$/u.test(id) || seen.has(id))
                fail(`${path}.id`);
            seen.add(id);
            const attempts = item["attempts"];
            if (typeof attempts !== "number" ||
                !Number.isInteger(attempts) ||
                attempts < 1 ||
                attempts > 3)
                fail(`${path}.attempts`);
            const pending = {
                id,
                intentHash: bytes(item["intentHash"], 32, `${path}.intentHash`),
                utxoHashes: array(item["noteHashes"], `${path}.noteHashes`).map((hash, index) => bytes(hash, 32, `${path}.noteHashes[${String(index)}]`)),
                attempts,
                signature: signature(item["signature"], `${path}.signature`),
                lastValidBlockHeight: unsigned(item["lastValidBlockHeight"], `${path}.lastValidBlockHeight`),
            };
            const known = new Map(wallet.utxos().map((entry) => [bytesKey(entry.outputContext.hash), entry]));
            if (new Set(pending.utxoHashes.map(bytesKey)).size !== pending.utxoHashes.length ||
                pending.utxoHashes.some((hash) => !known.has(bytesKey(hash))))
                fail(`${path}.noteHashes`);
            const unspent = pending.utxoHashes.filter((hash) => !known.get(bytesKey(hash))?.spent);
            const reservation = wallet._reservationEntries().find((entry) => entry.id === id);
            if (unspent.length !== 0 &&
                (reservation === undefined ||
                    reservation.expiresAtMs !== null ||
                    reservation.utxoHashes.length !== pending.utxoHashes.length ||
                    reservation.utxoHashes.some((hash, index) => bytesKey(hash) !== bytesKey(pending.utxoHashes[index]))))
                fail(`${path}.reservation`);
            wallet._setPendingSubmission(pending);
        }
        wallet._restoreReservations(wallet
            ._reservationEntries()
            .filter((entry) => entry.expiresAtMs !== null || seen.has(entry.id)));
    }
    return wallet;
}
function hydrateReservations(wallet, value, version) {
    const reserved = new Set();
    const seen = new Set();
    wallet._restoreReservations(array(value, "reservations").map((entry, index) => {
        const path = `reservations[${String(index)}]`;
        const item = record(entry, path);
        const id = item["id"];
        if (typeof id !== "string" || !/^[0-9a-f]{32}$/u.test(id) || seen.has(id))
            fail(`${path}.id`);
        seen.add(id);
        const utxoHashes = array(item["noteHashes"], `${path}.noteHashes`).map((hash, hashIndex) => {
            const decoded = bytes(hash, 32, `${path}.noteHashes[${String(hashIndex)}]`);
            if (reserved.has(bytesKey(decoded)))
                fail(`${path}.noteHashes`);
            reserved.add(bytesKey(decoded));
            return decoded;
        });
        return Object.freeze({
            id,
            utxoHashes,
            expiresAtMs: version >= 4 && item["expiresAtMs"] === null
                ? null
                : signed(item["expiresAtMs"], `${path}.expiresAtMs`),
        });
    }));
}
function hydrateCheckpoints(wallet, value) {
    const streams = record(value, "syncCheckpoints");
    for (const stream of ["transactions", "proofless", "nullifiers"]) {
        array(streams[stream], `syncCheckpoints.${stream}`).forEach((entry, index) => {
            const field = `syncCheckpoints.${stream}[${String(index)}]`;
            const item = record(entry, field);
            const key = item["key"];
            if (typeof key !== "string" || !/^[0-9a-f]{64}$/u.test(key))
                fail(`${field}.key`);
            wallet._setSyncCheckpoint(stream, key, unsigned(item["slot"], `${field}.slot`));
        });
    }
}
function serializeViewingKeyEntry(value) {
    return {
        viewingPublicKey: encode(value.viewingPublicKey.toBytes()),
        createdAt: value.createdAt.toString(),
    };
}
function deserializeViewingKeyEntry(value, index) {
    const path = `viewingKeyHistory[${String(index)}]`;
    const entry = record(value, path);
    if (Object.keys(entry).some((key) => key !== "viewingPublicKey" && key !== "createdAt")) {
        fail(path);
    }
    return {
        viewingPublicKey: X25519PublicKey.fromBytes(bytes(entry["viewingPublicKey"], 33, `${path}.viewingPublicKey`)),
        createdAt: signed(entry["createdAt"], `${path}.createdAt`),
    };
}
function serializeUtxo(value) {
    return {
        owner: encode(value.utxo.owner.toBytes()),
        asset: value.utxo.asset,
        amount: value.utxo.amount.toString(),
        blinding: encode(value.utxo.blinding),
        data: value.utxo.data.records().map((record) => ({
            kind: record.kind,
            bytes: encode(record.bytes),
        })),
        ...(value.utxo.ringProgramId === undefined ? {} : { ringProgramId: value.utxo.ringProgramId }),
        outputContext: {
            hash: encode(value.outputContext.hash),
            tree: value.outputContext.tree,
            leafIndex: value.outputContext.leafIndex.toString(),
        },
        nullifier: encode(value.nullifier),
        ...(value.dataHash === undefined ? {} : { dataHash: encode(value.dataHash) }),
        ...(value.ringDataHash === undefined ? {} : { ringDataHash: encode(value.ringDataHash) }),
        spent: value.spent,
    };
}
function deserializeUtxo(value, index) {
    const path = `utxos[${String(index)}]`;
    const entry = record(value, path);
    const context = record(entry["outputContext"], `${path}.outputContext`);
    const records = array(entry["data"], `${path}.data`).map((value, recordIndex) => {
        const recordPath = `${path}.data[${String(recordIndex)}]`;
        const item = record(value, recordPath);
        const kind = item["kind"];
        if (kind !== "ringData" && kind !== "utxoData" && kind !== "memo") {
            fail(`${recordPath}.kind`);
        }
        return {
            kind,
            bytes: bytes(item["bytes"], undefined, `${recordPath}.bytes`),
        };
    });
    return {
        utxo: new Utxo({
            owner: ShieldedPublicKey.fromBytes(bytes(entry["owner"], 34, `${path}.owner`)),
            asset: address(entry["asset"], `${path}.asset`),
            amount: unsigned(entry["amount"], `${path}.amount`),
            blinding: bytes(entry["blinding"], 32, `${path}.blinding`),
            data: new Data(records),
            ...(entry["ringProgramId"] === undefined
                ? {}
                : { ringProgramId: address(entry["ringProgramId"], `${path}.ringProgramId`) }),
        }),
        outputContext: {
            hash: bytes(context["hash"], 32, `${path}.outputContext.hash`),
            tree: address(context["tree"], `${path}.outputContext.tree`),
            leafIndex: unsigned(context["leafIndex"], `${path}.outputContext.leafIndex`),
        },
        nullifier: bytes(entry["nullifier"], 32, `${path}.nullifier`),
        ...(entry["dataHash"] === undefined
            ? {}
            : { dataHash: bytes(entry["dataHash"], 32, `${path}.dataHash`) }),
        ...(entry["ringDataHash"] === undefined
            ? {}
            : { ringDataHash: bytes(entry["ringDataHash"], 32, `${path}.ringDataHash`) }),
        spent: boolean(entry["spent"], `${path}.spent`),
    };
}
function serializeTransaction(value) {
    return {
        id: {
            signature: value.id.signature,
            slot: value.id.slot.toString(),
            index: value.id.index.toString(),
        },
        kind: value.kind,
        direction: value.direction,
        status: value.status,
        asset: value.asset,
        amount: value.amount.toString(),
        ...(value.counterpartyViewingPublicKey === undefined
            ? {}
            : { counterpartyViewingPublicKey: encode(value.counterpartyViewingPublicKey.toBytes()) }),
    };
}
function deserializeTransaction(value, index) {
    const path = `transactions[${String(index)}]`;
    const item = record(value, path);
    const id = record(item["id"], `${path}.id`);
    const kind = item["kind"];
    if (kind !== "deposit" &&
        kind !== "privateTransfer" &&
        kind !== "ringEntry" &&
        kind !== "publicWithdrawal" &&
        kind !== "split" &&
        kind !== "merge") {
        fail(`${path}.kind`);
    }
    const direction = item["direction"];
    if (direction !== "inbound" && direction !== "outbound" && direction !== "selfTransfer") {
        fail(`${path}.direction`);
    }
    if (item["status"] !== "confirmed")
        fail(`${path}.status`);
    return {
        id: {
            signature: signature(id["signature"], `${path}.id.signature`),
            slot: unsigned(id["slot"], `${path}.id.slot`),
            index: unsigned(id["index"], `${path}.id.index`),
        },
        kind,
        direction,
        status: "confirmed",
        asset: address(item["asset"], `${path}.asset`),
        amount: unsigned(item["amount"], `${path}.amount`),
        ...(item["counterpartyViewingPublicKey"] === undefined
            ? {}
            : {
                counterpartyViewingPublicKey: X25519PublicKey.fromBytes(bytes(item["counterpartyViewingPublicKey"], 33, `${path}.counterpartyViewingPublicKey`)),
            }),
    };
}
function encode(value) {
    return encodeBase64.decode(value);
}
function unhex(value) {
    if (!/^[0-9a-f]{64}$/.test(value))
        fail("nullifiers");
    return Uint8Array.from({ length: 32 }, (_, index) => Number.parseInt(value.slice(index * 2, index * 2 + 2), 16));
}
function bytes(value, length, field) {
    return length === undefined
        ? decode.base64(value, field)
        : decode.fixedBytes(value, length, field);
}
function unsigned(value, field) {
    const parsed = decimal(value, field);
    if (parsed < 0n || parsed > U64_MAX)
        fail(field);
    return parsed;
}
function signed(value, field) {
    const parsed = decimal(value, field);
    if (parsed < I64_MIN || parsed > I64_MAX)
        fail(field);
    return parsed;
}
function decimal(value, field) {
    if (typeof value !== "string" || !/^(?:0|-?[1-9][0-9]*)$/.test(value))
        fail(field);
    try {
        return BigInt(value);
    }
    catch {
        fail(field);
    }
}
const decode = wireDecoder((field) => new TransactionError("TRANSACTION_DESERIALIZE", { field }));
const { address, signature, boolean, list: array, record } = decode;
function fail(field) {
    throw new TransactionError("TRANSACTION_DESERIALIZE", { field });
}
