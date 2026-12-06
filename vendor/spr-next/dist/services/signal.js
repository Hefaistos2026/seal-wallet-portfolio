import { TransportFailure } from "./transport.js";
export function composeSignal(context) {
    const timeoutMs = context?.timeoutMs;
    if (timeoutMs !== undefined && (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0)) {
        throw new TransportFailure("context", "request timeout is invalid", { field: "timeoutMs" });
    }
    if (context?.signal?.aborted === true) {
        throw new TransportFailure("aborted", "request was aborted", { retryable: false });
    }
    const controller = new AbortController();
    let timeout;
    let didTimeOut = false;
    const abortFromCaller = () => {
        controller.abort();
    };
    context?.signal?.addEventListener("abort", abortFromCaller, { once: true });
    if (timeoutMs !== undefined) {
        timeout = setTimeout(() => {
            didTimeOut = true;
            controller.abort();
        }, timeoutMs);
    }
    return {
        signal: controller.signal,
        timedOut: () => didTimeOut,
        cleanup() {
            if (timeout !== undefined)
                clearTimeout(timeout);
            context?.signal?.removeEventListener("abort", abortFromCaller);
        },
    };
}
