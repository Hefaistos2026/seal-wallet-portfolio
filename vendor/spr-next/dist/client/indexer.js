import { checkedHistoryFilters } from "../interface/page.js";
import { checkedPaginationToken } from "../interface/pagination-token.js";
import { KeypairError } from "../keypair/error.js";
import { X25519PublicKey } from "../keypair/x25519.js";
import { isAddress } from "@solana/kit";
import { SprApi, ApiError } from "../api/index.js";
import { hash, hashBytes, limit } from "../indexer/scalars.js";
import { MAX_USER_RECORD_OWNERS } from "../interface/indexer-limits.js";
import { ClientError, isClientError } from "./error.js";
import { decodeBase64 } from "./internal.js";
import { DEFAULT_INDEXER_POLL_CONFIG, pollUntil, validatePollConfig, } from "./retry.js";
import {} from "./rpc.js";
export class SprIndexer {
    #api;
    constructor(api) {
        if (!(api instanceof SprApi)) {
            throw new ClientError("CLIENT_INVALID_INDEXER", {
                details: { field: "api" },
            });
        }
        this.#api = api;
    }
    getEncryptedUtxosByTags(request, config, context) {
        const owned = copyTagRequest(request);
        return pollIndexer(config, context, async () => {
            const method = "getEncryptedUtxosByTags";
            try {
                const response = await this.#api.getEncryptedUtxosByTags({
                    tags: owned.tags.map((tag) => hash(tag)),
                    ...(owned.ringProgramId === undefined ? {} : { ringProgramId: owned.ringProgramId }),
                    ...wirePageControls(owned),
                }, context);
                return convertEncryptedUtxosResponse(response, method);
            }
            catch (cause) {
                throw wrapIndexer(cause, method);
            }
        });
    }
    getShieldedTransactionsByTags(request, config, context) {
        const owned = copyTagRequest(request);
        return pollIndexer(config, context, async () => {
            const method = "getShieldedTransactionsByTags";
            try {
                const response = await this.#api.getShieldedTransactionsByTags({
                    tags: owned.tags.map((tag) => hash(tag)),
                    ...(owned.ringProgramId === undefined ? {} : { ringProgramId: owned.ringProgramId }),
                    ...wirePageControls(owned),
                }, context);
                return convertShieldedTransactionsResponse(response, method);
            }
            catch (cause) {
                throw wrapIndexer(cause, method);
            }
        });
    }
    getShieldedTransactionsByNullifiers(request, config, context) {
        const owned = copyNullifierRequest(request);
        return pollIndexer(config, context, async () => {
            const method = "getShieldedTransactionsByNullifiers";
            try {
                const response = await this.#api.getShieldedTransactionsByNullifiers({
                    nullifiers: owned.nullifiers.map((nullifier) => hash(nullifier)),
                    ...wirePageControls(owned),
                }, context);
                return convertShieldedTransactionsResponse(response, method);
            }
            catch (cause) {
                throw wrapIndexer(cause, method);
            }
        });
    }
    getUserRecords(owners, config, context) {
        const requested = copyOwners(owners);
        return pollIndexer(config, context, async () => {
            const method = "getUserRecords";
            try {
                const response = await this.#api.getUserRecords({ owners: requested }, context);
                if (response.records.length !== requested.length) {
                    throw invalidResponse(method, "$.records", requested.length, response.records.length);
                }
                return Object.freeze({
                    context: Object.freeze({
                        blockTime: response.context.blockTime,
                        slot: response.context.slot,
                    }),
                    records: Object.freeze(requested.map((owner, index) => {
                        const record = response.records[index];
                        const path = `$.records[${String(index)}]`;
                        if (record === undefined)
                            throw invalidResponse(method, path);
                        return record === null ? null : convertRegistryRecord(record, owner, method, path);
                    })),
                });
            }
            catch (cause) {
                throw wrapIndexer(cause, method);
            }
        });
    }
    getShieldedTransactionsBySignature(signature, config, context) {
        return pollIndexer(config, context, async () => {
            const method = "getShieldedTransactionsBySignature";
            try {
                const response = await this.#api.getShieldedTransactionsBySignature({ txSignature: signature }, context);
                return convertShieldedTransactionsBySignatureResponse(response, method);
            }
            catch (cause) {
                throw wrapIndexer(cause, method);
            }
        });
    }
    getMerkleProofs(treeAccount, leaves, config, context) {
        const requested = copyLeaves(leaves);
        return pollIndexer(config, context, async () => {
            const method = "getMerkleProofs";
            try {
                const response = await this.#api.getMerkleProofs({ treeAccount, leaves: requested.map((leaf) => hash(leaf)) }, context);
                return Object.freeze({
                    context: Object.freeze({
                        blockTime: response.context.blockTime,
                        slot: response.context.slot,
                    }),
                    proofs: Object.freeze(response.proofs.map(convertMerkleProof)),
                });
            }
            catch (cause) {
                throw wrapIndexer(cause, method);
            }
        });
    }
    getNonInclusionProofs(treeAccount, leaves, config, context) {
        const requested = copyLeaves(leaves);
        return pollIndexer(config, context, async () => {
            const method = "getNonInclusionProofs";
            try {
                const response = await this.#api.getNonInclusionProofs({ treeAccount, leaves: requested.map((leaf) => hash(leaf)) }, context);
                return Object.freeze({
                    context: Object.freeze({
                        blockTime: response.context.blockTime,
                        slot: response.context.slot,
                    }),
                    proofs: Object.freeze(response.proofs.map(convertNonInclusionProof)),
                });
            }
            catch (cause) {
                throw wrapIndexer(cause, method);
            }
        });
    }
}
function copyOwners(owners) {
    const values = owners;
    if (!Array.isArray(values)) {
        throw new ClientError("CLIENT_INVALID_FIELD", { details: { field: "owners" } });
    }
    if (values.length < 1 || values.length > MAX_USER_RECORD_OWNERS) {
        throw new ClientError("CLIENT_INVALID_LENGTH", {
            details: {
                field: "owners",
                expected: values.length < 1 ? 1 : MAX_USER_RECORD_OWNERS,
                actual: values.length,
            },
        });
    }
    return Object.freeze(values.map((owner, index) => {
        if (typeof owner !== "string" || !isAddress(owner)) {
            throw new ClientError("CLIENT_INVALID_FIELD", {
                details: { field: `owners[${String(index)}]` },
            });
        }
        return owner;
    }));
}
/** The indexer answers from the owner's canonical record, so the record's owner is the requested one. */
function convertRegistryRecord(record, owner, method, path) {
    if (record.owner !== owner)
        throw invalidResponse(method, `${path}.owner`);
    return Object.freeze({
        owner: record.owner,
        nullifierPublicKey: hashBytes(record.nullifierPubkey),
        viewingPublicKey: decodeX25519(record.viewingPubkey, method, `${path}.viewingPubkey`),
        mergeEncryption: record.mergeEncryption,
    });
}
function copyTagRequest(request) {
    return Object.freeze({
        tags: copyFixedBytes(request.tags, 32, "tags"),
        ...(request.ringProgramId === undefined ? {} : { ringProgramId: request.ringProgramId }),
        ...copyPageControls(request),
    });
}
function copyNullifierRequest(request) {
    return Object.freeze({
        nullifiers: copyFixedBytes(request.nullifiers, 32, "nullifiers"),
        ...copyPageControls(request),
    });
}
function copyPageControls(request) {
    const paginationToken = copiedPaginationToken(request.paginationToken);
    const filters = checkedHistoryFilters(request.filters, (field) => new ClientError("CLIENT_INVALID_CONFIG", { details: { field } }));
    return {
        ...(paginationToken === undefined ? {} : { paginationToken }),
        ...(request.limit === undefined ? {} : { limit: checkedPageLimit(request.limit) }),
        ...(filters === undefined ? {} : { filters }),
        ...(request.minContextSlot === undefined ? {} : { minContextSlot: request.minContextSlot }),
    };
}
function wirePageControls(owned) {
    return {
        ...(owned.paginationToken === undefined ? {} : { paginationToken: owned.paginationToken }),
        ...(owned.limit === undefined ? {} : { limit: limit(BigInt(owned.limit)) }),
        ...(owned.filters === undefined ? {} : { filters: owned.filters }),
        ...(owned.minContextSlot === undefined ? {} : { minContextSlot: owned.minContextSlot }),
    };
}
function copiedPaginationToken(token) {
    if (token === undefined)
        return undefined;
    try {
        return checkedPaginationToken(token);
    }
    catch {
        throw new ClientError("CLIENT_INVALID_CONFIG", { details: { field: "paginationToken" } });
    }
}
function checkedPageLimit(value) {
    if (!Number.isSafeInteger(value) || value < 1 || value > 1000) {
        throw new ClientError("CLIENT_INVALID_INTEGER", { details: { field: "limit" } });
    }
    return value;
}
function copyLeaves(leaves) {
    return copyFixedBytes(leaves, 32, "leaves");
}
function copyFixedBytes(values, expected, field) {
    return Object.freeze(values.map((value, index) => {
        if (!(value instanceof Uint8Array) || value.length !== expected) {
            throw new ClientError("CLIENT_INVALID_LENGTH", {
                details: {
                    field: `${field}[${String(index)}]`,
                    expected,
                    actual: value instanceof Uint8Array ? value.length : -1,
                },
            });
        }
        return new Uint8Array(value);
    }));
}
function convertMerkleProof(proof) {
    return Object.freeze({
        leaf: copyHash(proof.leaf),
        merkleContext: Object.freeze({ ...proof.merkleContext }),
        path: Object.freeze(proof.path.map(copyHash)),
        leafIndex: proof.leafIndex,
        root: copyHash(proof.root),
        rootSeq: proof.rootSeq,
        rootIndex: proof.rootIndex,
    });
}
function convertNonInclusionProof(proof) {
    return Object.freeze({
        leaf: copyHash(proof.leaf),
        merkleContext: Object.freeze({ ...proof.merkleContext }),
        path: Object.freeze(proof.path.map(copyHash)),
        lowElement: copyHash(proof.lowElement),
        lowElementIndex: proof.lowElementIndex,
        highElement: copyHash(proof.highElement),
        highElementIndex: proof.highElementIndex,
        root: copyHash(proof.root),
        rootSeq: proof.rootSeq,
        rootIndex: proof.rootIndex,
    });
}
function copyHash(value) {
    return new Uint8Array(hashBytes(value));
}
function convertEncryptedUtxosResponse(response, method) {
    return Object.freeze({
        context: Object.freeze({ blockTime: response.context.blockTime, slot: response.context.slot }),
        data: Object.freeze(response.data.map((group, index) => Object.freeze({
            slot: group.slot,
            signature: group.signature,
            outputs: Object.freeze(group.outputs.map((item, outputIndex) => convertEncryptedUtxoMatch(item, method, `$.data[${index}].outputs[${outputIndex}]`))),
        }))),
        paginationToken: response.paginationToken,
    });
}
function convertEncryptedUtxoMatch(item, method, path) {
    const txViewingPk = item.txViewingPk === undefined
        ? undefined
        : decodeTransactionX25519(item.txViewingPk, `${path}.tx_viewing_pk`);
    return Object.freeze({
        slot: item.slot,
        txSignature: item.txSignature,
        outputSlot: convertOutputSlot(item.outputSlot),
        ...(txViewingPk === undefined ? {} : { txViewingPk }),
        ...(item.salt === undefined ? {} : { salt: decodeSalt(item.salt, method, `${path}.salt`) }),
    });
}
function convertShieldedTransactionsResponse(response, method) {
    return Object.freeze({
        context: Object.freeze({ blockTime: response.context.blockTime, slot: response.context.slot }),
        data: Object.freeze(response.data.map((group, index) => Object.freeze({
            slot: group.slot,
            signature: group.signature,
            events: Object.freeze(group.events.map((item, eventIndex) => convertShieldedTransaction(item, method, `$.data[${index}].events[${eventIndex}]`))),
        }))),
        paginationToken: response.paginationToken,
    });
}
function convertShieldedTransactionsBySignatureResponse(response, method) {
    return Object.freeze({
        context: Object.freeze({ blockTime: response.context.blockTime, slot: response.context.slot }),
        transactions: Object.freeze(response.transactions.map((item, index) => Object.freeze({
            eventIndex: item.eventIndex,
            transaction: convertShieldedTransaction(item.transaction, method, `$.transactions[${String(index)}].transaction`),
        }))),
    });
}
export function convertShieldedTransaction(item, method, path) {
    const txViewingPublicKey = item.txViewingPk === undefined
        ? undefined
        : decodeTransactionX25519(item.txViewingPk, `${path}.tx_viewing_pk`);
    return Object.freeze({
        slot: item.slot,
        txSignature: item.txSignature,
        ...(item.eventIndex === undefined ? {} : { eventIndex: item.eventIndex }),
        ...(txViewingPublicKey === undefined ? {} : { txViewingPublicKey }),
        ...(item.salt === undefined ? {} : { salt: decodeSalt(item.salt, method, `${path}.salt`) }),
        outputSlots: Object.freeze(item.outputSlots.map(convertOutputSlot)),
        messages: Object.freeze(item.messages.map((message) => Object.freeze({
            viewTag: copyHash(message.viewTag),
            data: decodeBase64(message.payload, "message.payload"),
        }))),
        nullifiers: Object.freeze(item.nullifiers.map(copyHash)),
        proofless: item.proofless,
        ...(item.ringConfig === undefined ? {} : { ringConfig: item.ringConfig }),
        ...(item.ringProgramId === undefined ? {} : { ringProgramId: item.ringProgramId }),
    });
}
function convertOutputSlot(slot) {
    return Object.freeze({
        viewTag: copyHash(slot.viewTag),
        outputContext: Object.freeze({
            hash: copyHash(slot.outputContext.hash),
            tree: slot.outputContext.tree,
            treeId: slot.outputContext.treeId,
            leafIndex: slot.outputContext.leafIndex,
        }),
        payload: decodeBase64(slot.payload, "output_slot.payload"),
    });
}
export function decodeX25519(value, method, path) {
    const bytes = decodeBase64(value, path);
    if (bytes.length !== 33)
        throw invalidResponse(method, path, 33, bytes.length);
    try {
        return X25519PublicKey.fromBytes(bytes);
    }
    catch {
        throw invalidResponse(method, path);
    }
}
/** Chosen by the sender, a malformed transaction key reads as absent and leaves its outputs undecryptable. */
function decodeTransactionX25519(value, path) {
    const bytes = decodeBase64(value, path);
    if (bytes.length !== 33)
        return undefined;
    try {
        return X25519PublicKey.fromBytes(bytes);
    }
    catch (error) {
        if (error instanceof KeypairError && error.code === "KEYPAIR_INVALID_PUBLIC_KEY") {
            return undefined;
        }
        throw error;
    }
}
function decodeSalt(value, method, path) {
    const bytes = decodeBase64(value, path);
    if (bytes.length !== 16)
        throw invalidResponse(method, path, 16, bytes.length);
    return bytes;
}
async function pollIndexer(config, context, request) {
    const rawConfig = config;
    if (rawConfig !== undefined &&
        (typeof rawConfig !== "object" ||
            rawConfig === null ||
            ((rawConfig["requireSlot"] ?? undefined) !== undefined &&
                typeof rawConfig["requireSlot"] !== "bigint"))) {
        throw new ClientError("CLIENT_INVALID_POLL_CONFIG", {
            details: { field: "requireSlot" },
        });
    }
    const target = config?.requireSlot;
    if (target === undefined)
        return request();
    const poll = validatePollConfig(config?.poll ?? DEFAULT_INDEXER_POLL_CONFIG);
    const attempts = poll.numRetries + 1;
    let latest;
    let responses = 0;
    try {
        return await pollUntil(request, (response) => {
            responses++;
            latest = response.context.slot;
            return latest >= target;
        }, { config: poll, ...(context === undefined ? {} : { context }) });
    }
    catch (cause) {
        // Fewer responses than attempts means the schedule ended on a failure, so
        // `cause` already carries the precise reason and its structured cause.
        if (latest === undefined || responses !== attempts)
            throw cause;
        if (!isClientError(cause) || cause.code !== "CLIENT_POLL_TIMED_OUT")
            throw cause;
        throw new ClientError("CLIENT_INDEXER_NOT_CAUGHT_UP", {
            details: {
                target: target.toString(),
                latest: latest.toString(),
                attempts,
            },
        });
    }
}
export function wrapIndexer(cause, method) {
    if (isClientError(cause))
        return cause;
    const rpcCode = cause instanceof ApiError && cause.code === "API_JSON_RPC"
        ? cause.details?.["rpcCode"]
        : undefined;
    if (rpcCode === -32016) {
        return new ClientError("CLIENT_INDEXER", { details: { method, retryable: true }, cause });
    }
    const code = externalCode(cause);
    if (code === "API_ABORTED")
        return new ClientError("CLIENT_ABORTED", { details: { method } });
    if (code === "API_TIMEOUT") {
        return new ClientError("CLIENT_TIMEOUT", {
            details: { method, retryable: true },
            cause,
        });
    }
    if (code === "API_REQUEST") {
        return new ClientError("CLIENT_REQUEST", {
            details: { method, retryable: true },
            cause,
        });
    }
    // `-32008` is Photon refusing to send a response above its own 10 MiB limit.
    if (code === "API_RESPONSE_TOO_LARGE" || rpcCode === -32008) {
        return new ClientError("CLIENT_INDEXER_RESPONSE_TOO_LARGE", { details: { method }, cause });
    }
    if (code === "API_INVALID_RESULT") {
        return new ClientError("CLIENT_INVALID_RPC_RESPONSE", {
            details: { method, ...safePath(cause) },
            cause,
        });
    }
    return new ClientError("CLIENT_INDEXER", {
        details: { method, retryable: apiRetryable(cause) },
        cause,
    });
}
// The API layer already classified the failure. An unrecognized shape counts as
// fatal so a rejected request cannot consume the whole polling schedule.
function apiRetryable(cause) {
    if (typeof cause !== "object" || cause === null || !("details" in cause))
        return false;
    const details = cause.details;
    return (typeof details === "object" &&
        details !== null &&
        "retryable" in details &&
        details.retryable === true);
}
function externalCode(cause) {
    if (typeof cause === "object" &&
        cause !== null &&
        "code" in cause &&
        typeof cause.code === "string") {
        return cause.code;
    }
    return undefined;
}
function safePath(cause) {
    if (typeof cause !== "object" || cause === null || !("details" in cause))
        return {};
    const details = cause.details;
    if (typeof details !== "object" || details === null || !("path" in details))
        return {};
    return typeof details.path === "string" ? { path: details.path } : {};
}
export function invalidResponse(method, path, expected, actual) {
    return new ClientError("CLIENT_INVALID_RPC_RESPONSE", {
        details: {
            method,
            path,
            ...(expected === undefined ? {} : { expected }),
            ...(actual === undefined ? {} : { actual }),
        },
    });
}
