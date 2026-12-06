import { createSolanaRpc, createSolanaRpcFromTransport, createSolanaRpcSubscriptions, isSolanaError, setTransactionMessageLifetimeUsingBlockhash, SOLANA_ERROR__JSON_RPC__METHOD_NOT_FOUND, SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR, SolanaError, } from "@solana/kit";
import { parseJsonWithBigInts, stringifyJsonWithBigInts } from "@solana/rpc-spec-types";
import { ClientError, isClientError } from "./error.js";
import { composeSignal } from "./internal.js";
/**
 * Without `fetch`, Solana RPC uses Kit's default transport and the global
 * `fetch`. Subscriptions use a WebSocket either way.
 */
export function createKitClients(input) {
    const rpcUrl = urlString(input.solanaRpcUrl, "solanaRpcUrl", ["http:", "https:"]);
    const subscriptionsUrl = input.solanaRpcSubscriptionsUrl === undefined
        ? defaultSolanaRpcSubscriptionsUrl(rpcUrl)
        : urlString(input.solanaRpcSubscriptionsUrl, "solanaRpcSubscriptionsUrl", ["ws:", "wss:"]);
    return Object.freeze({
        solanaRpc: input.fetch === undefined
            ? createSolanaRpc(rpcUrl)
            : createSolanaRpcFromTransport(fetchRpcTransport(rpcUrl, input.fetch)),
        solanaRpcSubscriptions: createSolanaRpcSubscriptions(subscriptionsUrl),
    });
}
/**
 * Kit's Solana RPC HTTP transport over a caller's `fetch`: integers cross the
 * wire as bigints and a non-2xx status throws Kit's
 * `SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR`. Identical concurrent requests are
 * not coalesced.
 */
function fetchRpcTransport(url, fetch) {
    return async ({ payload, signal, }) => {
        const response = await fetch(url, {
            body: stringifyJsonWithBigInts(payload),
            headers: { accept: "application/json", "content-type": "application/json; charset=utf-8" },
            method: "POST",
            ...(signal === undefined ? {} : { signal }),
        });
        if (!response.ok) {
            throw new SolanaError(SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR, {
                headers: response.headers,
                message: response.statusText,
                statusCode: response.status,
            });
        }
        // Kit's RPC layer applies the method's response transformers to this value.
        return parseJsonWithBigInts(await response.text());
    };
}
export async function runKitRpc(method, context, operation) {
    const signal = composeSignal(context, method);
    try {
        return await operation(signal.signal);
    }
    catch (cause) {
        throw operationError(method, signal, cause);
    }
    finally {
        signal.cleanup();
    }
}
function operationError(method, signal, cause) {
    if (isClientError(cause))
        return cause;
    if (isSolanaError(cause, SOLANA_ERROR__JSON_RPC__METHOD_NOT_FOUND)) {
        return new ClientError("CLIENT_UNSUPPORTED_RPC_METHOD", {
            details: { method },
            cause,
        });
    }
    if (signal.timedOut()) {
        return new ClientError("CLIENT_TIMEOUT", {
            details: { method, retryable: true },
            cause,
        });
    }
    if (signal.signal.aborted) {
        return new ClientError("CLIENT_ABORTED", {
            details: { method, retryable: false },
            cause,
        });
    }
    return new ClientError("CLIENT_RPC", {
        details: { method },
        cause,
    });
}
function urlString(value, field, protocols) {
    let url;
    try {
        url = new URL(value instanceof URL ? value.href : value);
    }
    catch {
        throw invalidUrl(field);
    }
    if (!protocols.includes(url.protocol) ||
        url.username !== "" ||
        url.password !== "" ||
        url.hash !== "") {
        throw invalidUrl(field);
    }
    return url.href;
}
export function defaultSolanaRpcSubscriptionsUrl(value) {
    const url = new URL(value);
    if (url.port !== "") {
        const port = Number(url.port);
        if (!Number.isSafeInteger(port) || port >= 65_535) {
            throw invalidUrl("solanaRpcUrl");
        }
        url.port = String(port + 1);
    }
    if (url.protocol === "http:")
        url.protocol = "ws:";
    else if (url.protocol === "https:")
        url.protocol = "wss:";
    return url.href;
}
function invalidUrl(field) {
    return new ClientError("CLIENT_INVALID_CONFIG", { details: { field } });
}
