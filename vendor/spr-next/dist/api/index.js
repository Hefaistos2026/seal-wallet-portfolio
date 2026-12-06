import { getEncryptedUtxosByTagsMethod, getMerkleProofsMethod, getNonInclusionProofsMethod, getShieldedTransactionsByNullifiersMethod, getShieldedTransactionsBySignatureMethod, getShieldedTransactionsByTagsMethod, getUserRecordsMethod, } from "../indexer/methods/index.js";
import { postJsonRpc, isObject } from "../services/jsonrpc.js";
import { TransportFailure, checkedApiKey, checkedEndpoint, checkedFetch, serviceUrl, } from "../services/transport.js";
const REQUEST_ID = "test-account";
// Photon's jsonrpsee server caps requests and responses at 10 MiB and answers a
// larger response with `-32008`. Wallet sync halves `pageLimit` on either.
const MAX_BODY_BYTES = 10 * 1024 * 1024;
export class ApiError extends Error {
    code;
    details;
    cause;
    constructor(code, message, options = {}) {
        super(message);
        this.name = "ApiError";
        this.code = code;
        if (options.details !== undefined)
            this.details = options.details;
        if (options.cause !== undefined)
            this.cause = options.cause;
    }
}
export class SprApi {
    #apiKey;
    #baseUrl;
    #fetch;
    constructor(config) {
        const parsed = parseConfig(config);
        this.#baseUrl = parsed.url;
        this.#fetch = parsed.fetch;
        if (parsed.apiKey !== undefined)
            this.#apiKey = parsed.apiKey;
    }
    getEncryptedUtxosByTags(request, context) {
        return this.call(getEncryptedUtxosByTagsMethod, request, context);
    }
    getShieldedTransactionsByTags(request, context) {
        return this.call(getShieldedTransactionsByTagsMethod, request, context);
    }
    getShieldedTransactionsByNullifiers(request, context) {
        return this.call(getShieldedTransactionsByNullifiersMethod, request, context);
    }
    getShieldedTransactionsBySignature(request, context) {
        return this.call(getShieldedTransactionsBySignatureMethod, request, context);
    }
    getMerkleProofs(request, context) {
        return this.call(getMerkleProofsMethod, request, context);
    }
    getNonInclusionProofs(request, context) {
        return this.call(getNonInclusionProofsMethod, request, context);
    }
    getUserRecords(request, context) {
        return this.call(getUserRecordsMethod, request, context);
    }
    async call(descriptor, request, context) {
        let params;
        try {
            params = descriptor.encodeRequest(request);
        }
        catch (error) {
            throw schemaError("API_INVALID_REQUEST", descriptor.name, error);
        }
        const url = serviceUrl(this.#baseUrl, descriptor.name, this.#apiKey);
        let result;
        try {
            result = await postJsonRpc({
                fetch: this.#fetch,
                url,
                rpcMethod: descriptor.name,
                params,
                id: REQUEST_ID,
                maxRequestBytes: MAX_BODY_BYTES,
                maxResponseBytes: MAX_BODY_BYTES,
            }, context);
        }
        catch (error) {
            throw apiFailure(error, descriptor.name);
        }
        try {
            const response = descriptor.decodeResponse(result);
            descriptor.validateResponse?.(response, request);
            return response;
        }
        catch (error) {
            throw schemaError("API_INVALID_RESULT", descriptor.name, error);
        }
    }
}
const API_CODE_BY_KIND = {
    config: "API_INVALID_CONFIG",
    context: "API_INVALID_CONTEXT",
    aborted: "API_ABORTED",
    timeout: "API_TIMEOUT",
    request: "API_REQUEST",
    requestTooLarge: "API_REQUEST_TOO_LARGE",
    responseTooLarge: "API_RESPONSE_TOO_LARGE",
    http: "API_HTTP",
    contentType: "API_INVALID_CONTENT_TYPE",
    text: "API_INVALID_TEXT",
    json: "API_INVALID_JSON",
    envelope: "API_INVALID_ENVELOPE",
    missingResult: "API_MISSING_RESULT",
    rpc: "API_JSON_RPC",
};
const API_MESSAGE_BY_KIND = {
    config: "API configuration is invalid",
    context: "Request timeout is invalid",
    aborted: "API request was aborted",
    timeout: "API request timed out",
    request: "API request failed",
    requestTooLarge: "JSON-RPC request body is too large",
    responseTooLarge: "API response body is too large",
    http: "API returned an HTTP error",
    contentType: "API response is not JSON",
    text: "API response is not valid UTF-8",
    json: "API response is not valid JSON",
    envelope: "API returned an invalid JSON-RPC envelope",
    missingResult: "JSON-RPC response omitted its result",
    rpc: "API returned a JSON-RPC error",
};
function apiFailure(error, method) {
    if (!(error instanceof TransportFailure))
        return error;
    return new ApiError(API_CODE_BY_KIND[error.kind], API_MESSAGE_BY_KIND[error.kind], {
        details: { method, ...error.facts },
    });
}
function parseConfig(config) {
    if (!isObject(config)) {
        throw new ApiError("API_INVALID_CONFIG", "API configuration must be an object", {
            details: { field: "config" },
        });
    }
    let url;
    let fetchImplementation;
    try {
        url = checkedEndpoint(config["url"], { field: "url", allowInsecureHttp: true });
        fetchImplementation = checkedFetch(config["fetch"]);
    }
    catch (error) {
        if (!(error instanceof TransportFailure))
            throw error;
        throw new ApiError("API_INVALID_CONFIG", "API configuration is invalid", {
            details: error.facts,
        });
    }
    let keyed;
    try {
        keyed = checkedApiKey(url, config["apiKey"]);
    }
    catch (error) {
        if (!(error instanceof TransportFailure))
            throw error;
        throw new ApiError("API_INVALID_CONFIG", error.message, { details: error.facts });
    }
    return {
        ...(keyed.apiKey === undefined ? {} : { apiKey: keyed.apiKey }),
        fetch: fetchImplementation,
        url: keyed.endpoint,
    };
}
function schemaError(code, method, error) {
    const schema = error;
    const schemaDetails = schema.details;
    const path = typeof schemaDetails?.["path"] === "string" ? safeSchemaPath(schemaDetails["path"]) : undefined;
    return new ApiError(code, code === "API_INVALID_REQUEST" ? "API request is invalid" : "API result is invalid", {
        details: {
            method,
            retryable: false,
            ...(typeof schema.code === "string" ? { schemaCode: schema.code } : {}),
            ...(path === undefined ? {} : { path }),
        },
    });
}
function safeSchemaPath(path) {
    const knownField = "(?:blockTime|context|data|events|filters|gt|gte|hash|highElement|highElementIndex|leaf|leafIndex|leaves|limit|lowElement|lowElementIndex|lt|lte|matches|mergeEncryption|merkleContext|minContextSlot|nullifierPubkey|nullifiers|outputContext|outputSlot|outputSlots|outputs|owner|owners|paginationToken|path|payload|proofless|proofs|records|root|rootIndex|rootSeq|salt|signature|slot|tags|transactions|tree|treeAccount|treeType|txSignature|txViewingPk|viewTag|viewingPubkey)";
    const pattern = new RegExp(`^\\$(?:(?:\\.${knownField})|(?:\\[\\d+\\]))*$`, "u");
    return path.length <= 256 && pattern.test(path) ? path : undefined;
}
