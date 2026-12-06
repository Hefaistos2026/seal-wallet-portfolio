/** @internal Key names that must never reach a thrown error's details. */
export const SECRET_KEY_PATTERN = /(secret|private|seed|blinding|nonce|scalar|signature)/iu;
/** @internal Primitives survive, secret-named keys and everything else do not. */
export function sanitizeDetails(details) {
    if (details === undefined)
        return undefined;
    const entries = Object.entries(details).flatMap(([key, value]) => {
        if (SECRET_KEY_PATTERN.test(key))
            return [];
        const safe = sanitizeValue(value);
        return safe === undefined ? [] : [[key, safe]];
    });
    if (entries.length === 0)
        return undefined;
    return Object.freeze(Object.fromEntries(entries));
}
function sanitizeValue(value) {
    switch (typeof value) {
        case "string":
        case "number":
        case "boolean":
            return value;
        case "bigint":
            return value.toString();
        default:
            return undefined;
    }
}
/** @internal */
export function extractCauseCode(cause) {
    if (typeof cause !== "object" || cause === null)
        return undefined;
    const code = cause.code;
    return typeof code === "string" ? code : undefined;
}
/** @internal The chain the wrapped cause carries, its own code first. */
export function extractCauseCodes(cause) {
    const code = extractCauseCode(cause);
    if (code === undefined)
        return [];
    const nested = cause.causeCodes;
    if (Array.isArray(nested) && nested.every((entry) => typeof entry === "string")) {
        return [code, ...nested];
    }
    return [code];
}
/** @internal Kept for debugging, invisible to enumeration and serialization. */
export function hideCause(error, cause) {
    if (cause === undefined)
        return;
    Object.defineProperty(error, "cause", {
        value: cause,
        enumerable: false,
        writable: false,
        configurable: true,
    });
}
