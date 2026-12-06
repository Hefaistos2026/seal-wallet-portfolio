import { extractCauseCode } from "../errors/internal.js";
import { ClientError, isClientError } from "./error.js";
import { composeSignal } from "./internal.js";
const MAX_U32 = 0xffff_ffff;
const MAX_U64 = 0xffffffffffffffffn;
const MAX_TIMER_DELAY_MS = 0x7fffffffn;
const RPC_CAUSE = Object.freeze({ category: "rpc" });
const INDEXER_CAUSE = Object.freeze({ category: "indexer" });
const INDEXER_TIMEOUT_CAUSE = Object.freeze({ category: "indexerTimeout" });
export const DEFAULT_INDEXER_POLL_CONFIG = Object.freeze({
    numRetries: 10,
    delayMs: 400n,
    maxDelayMs: 8000n,
});
export const DEFAULT_INDEXER_RPC_CONFIG = Object.freeze({
    poll: DEFAULT_INDEXER_POLL_CONFIG,
});
// Match the Rust CLI's bounded wait: projection lag must not make a valid
// transaction fail, and a bad indexer must not hold a caller forever.
const PROJECTION_TIMEOUT_MS = 120_000;
const PROJECTION_POLL = createIndexerPollConfig(240, 500n, 500n);
export function createIndexerPollConfig(numRetries, delayMs, maxDelayMs) {
    return validatePollConfig({ numRetries, delayMs, maxDelayMs });
}
export function createIndexerRpcConfig(poll = DEFAULT_INDEXER_POLL_CONFIG, requireSlot) {
    if (requireSlot !== undefined && typeof requireSlot !== "bigint") {
        throw invalidPollConfig("requireSlot");
    }
    const validated = validatePollConfig(poll);
    return Object.freeze(requireSlot === undefined ? { poll: validated } : { poll: validated, requireSlot });
}
/** Require the indexer to have persisted `slot` before answering. */
export function atSlot(slot, poll = DEFAULT_INDEXER_POLL_CONFIG) {
    return createIndexerRpcConfig(poll, slot);
}
export function validatePollConfig(config) {
    const candidate = config;
    if (typeof candidate !== "object" || candidate === null || Array.isArray(candidate)) {
        throw invalidPollConfig("poll");
    }
    const value = candidate;
    const numRetries = value["numRetries"];
    const delayMs = value["delayMs"];
    const maxDelayMs = value["maxDelayMs"];
    if (typeof numRetries !== "number" ||
        !Number.isSafeInteger(numRetries) ||
        numRetries < 0 ||
        numRetries > MAX_U32) {
        throw invalidPollConfig("numRetries", numRetries);
    }
    if (typeof delayMs !== "bigint" || delayMs < 0n || delayMs > MAX_U64) {
        throw invalidPollConfig("delayMs", delayMs);
    }
    if (typeof maxDelayMs !== "bigint" || maxDelayMs < 0n || maxDelayMs > MAX_U64) {
        throw invalidPollConfig("maxDelayMs", maxDelayMs);
    }
    return Object.freeze({ numRetries, delayMs, maxDelayMs });
}
export function attempts(config) {
    return validatePollConfig(config).numRetries + 1;
}
export function* backoff(config) {
    const poll = validatePollConfig(config);
    let delay = poll.delayMs < poll.maxDelayMs ? poll.delayMs : poll.maxDelayMs;
    for (let retry = 0; retry < poll.numRetries; retry++) {
        yield delay;
        delay = delay * 2n < poll.maxDelayMs ? delay * 2n : poll.maxDelayMs;
    }
}
export async function pollUntil(request, accept, options = {}) {
    if (typeof request !== "function")
        throw invalidPollConfig("request");
    if (typeof accept !== "function")
        throw invalidPollConfig("accept");
    const poll = validatePollConfig(options.config ?? DEFAULT_INDEXER_POLL_CONFIG);
    let lastCause;
    for (const delay of pollSchedule(poll)) {
        if (delay !== 0n)
            await sleep(delay, options.context);
        try {
            const response = await request();
            if (accept(response))
                return response;
            // A clean answer clears a recovered blip, so the exhausted schedule is
            // classified by the final attempt rather than by an earlier failure.
            lastCause = undefined;
        }
        catch (cause) {
            if (options.retryErrors === false)
                throw cause;
            const transient = retryCause(cause);
            if (transient === undefined)
                throw cause;
            lastCause = transient;
        }
    }
    if (options.onTimeout !== undefined)
        throw options.onTimeout(poll, lastCause);
    throw new ClientError("CLIENT_POLL_TIMED_OUT", {
        details: {
            attempts: attempts(poll),
            ...(lastCause === undefined ? {} : { lastCause }),
        },
    });
}
/**
 * Classify an exhausted poll by how the final attempt went, since that is the
 * freshest evidence of what the indexer is doing now. An attempt that answered
 * without the transaction means the indexer is behind; one that failed means it
 * never answered, which is not a lag report the caller should act on.
 */
export function indexerPollTimeout(config, lastCause, signature) {
    if (lastCause !== undefined) {
        return new ClientError("CLIENT_POLL_TIMED_OUT", {
            details: { attempts: attempts(config), lastCause },
        });
    }
    return new ClientError("CLIENT_INDEXER_TIMEOUT", {
        details: {
            attempts: attempts(config),
            ...(signature === undefined ? {} : { signature }),
        },
    });
}
export function withProofDataRetry(source, prove, context) {
    return source === "prover"
        ? waitForProjection(prove, new Set(["CLIENT_INDEXER_PROOF_DATA_NOT_READY"]), context, undefined, context?.timeoutMs ?? 600_000)
        : prove(context);
}
/** Refetches correlated chain and indexer state while an indexer projection catches up. */
export async function waitForProjection(read, retryable, context, poll = PROJECTION_POLL, maxWaitMs = PROJECTION_TIMEOUT_MS) {
    let last;
    const operation = composeSignal(overallContext(context, maxWaitMs), "waitForProjection");
    const attemptContext = Object.freeze({ signal: operation.signal });
    let rejectAborted;
    const aborted = new Promise((_resolve, reject) => {
        rejectAborted = reject;
    });
    const abort = () => rejectAborted?.(new ClientError("CLIENT_ABORTED"));
    operation.signal.addEventListener("abort", abort, { once: true });
    try {
        const result = await pollUntil(async () => {
            try {
                const value = await Promise.race([read(attemptContext), aborted]);
                return { kind: "ready", value };
            }
            catch (cause) {
                const code = extractCauseCode(cause);
                if (!(cause instanceof Error) || code === undefined || !retryable.has(code))
                    throw cause;
                last = cause;
                return { kind: "retry", error: cause };
            }
        }, (attempt) => attempt.kind === "ready", {
            config: poll,
            context: attemptContext,
            retryErrors: false,
            onTimeout: (config) => last ?? pollTimedOut(config),
        });
        if (result.kind === "retry")
            throw result.error;
        return result.value;
    }
    catch (cause) {
        if (operation.timedOut())
            throw last ?? pollTimedOut(poll);
        throw cause;
    }
    finally {
        operation.signal.removeEventListener("abort", abort);
        operation.cleanup();
    }
}
function* pollSchedule(config) {
    yield 0n;
    yield* backoff(config);
}
export function retryCause(error) {
    if (!isClientError(error))
        return undefined;
    switch (error.code) {
        case "CLIENT_RPC":
        case "CLIENT_INVALID_RPC_RESPONSE":
            return RPC_CAUSE;
        case "CLIENT_INDEXER_TIMEOUT":
            return INDEXER_TIMEOUT_CAUSE;
        case "CLIENT_INDEXER":
            return retryableDetail(error) ? INDEXER_CAUSE : undefined;
        case "CLIENT_TIMEOUT":
        case "CLIENT_REQUEST":
            return retryableDetail(error) ? transportCause(error) : undefined;
        default:
            return undefined;
    }
}
export function isRetryable(cause) {
    return retryCause(cause) !== undefined;
}
function retryableDetail(error) {
    const details = error.details;
    return (typeof details === "object" &&
        details !== null &&
        "retryable" in details &&
        details.retryable === true);
}
// Both adapters raise the shared transport codes, but only `SprIndexer`
// attaches an indexer transport cause, and Rust folds those failures
// into `ClientError::Indexer` rather than `ClientError::Rpc`.
function transportCause(error) {
    const cause = error.cause;
    if (cause === undefined || cause.category !== "external")
        return RPC_CAUSE;
    return cause.code?.startsWith("API_") === true ? INDEXER_CAUSE : RPC_CAUSE;
}
async function sleep(delayMs, context) {
    let remaining = delayMs;
    do {
        assertNotAborted(context);
        const chunk = remaining < MAX_TIMER_DELAY_MS ? remaining : MAX_TIMER_DELAY_MS;
        if (chunk === 0n)
            return;
        await sleepChunk(Number(chunk), context);
        remaining -= chunk;
    } while (remaining > 0n);
}
function sleepChunk(delayMs, context) {
    return new Promise((resolve, reject) => {
        const finish = () => {
            context?.signal?.removeEventListener("abort", abort);
            resolve();
        };
        const timeout = setTimeout(finish, delayMs);
        const abort = () => {
            clearTimeout(timeout);
            context?.signal?.removeEventListener("abort", abort);
            reject(new ClientError("CLIENT_ABORTED"));
        };
        context?.signal?.addEventListener("abort", abort, { once: true });
    });
}
function assertNotAborted(context) {
    if (context?.signal?.aborted === true) {
        throw new ClientError("CLIENT_ABORTED");
    }
}
function invalidPollConfig(field, value) {
    return new ClientError("CLIENT_INVALID_POLL_CONFIG", {
        details: {
            field,
            ...(value === undefined ? {} : { value: printableValue(value) }),
        },
    });
}
function printableValue(value) {
    switch (typeof value) {
        case "bigint":
        case "boolean":
        case "number":
        case "string":
            return String(value);
        default:
            return typeof value;
    }
}
function overallContext(context, maxWaitMs) {
    const requested = context?.timeoutMs;
    const timeoutMs = requested === undefined || (Number.isSafeInteger(requested) && requested > 0)
        ? Math.min(requested ?? maxWaitMs, maxWaitMs)
        : requested;
    return {
        ...(context?.signal === undefined ? {} : { signal: context.signal }),
        timeoutMs,
    };
}
function pollTimedOut(config) {
    return new ClientError("CLIENT_POLL_TIMED_OUT", {
        details: { attempts: attempts(config) },
    });
}
