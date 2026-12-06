/** @internal Key names that must never reach a thrown error's details. */
export declare const SECRET_KEY_PATTERN: RegExp;
/**
 * The `toJSON` shape of SDK errors, `causeCodes` lists the wrapped operation
 * chain outermost first.
 */
export interface ErrorEnvelope {
    readonly name: string;
    readonly code: string;
    readonly details?: Readonly<Record<string, unknown>>;
    readonly causeCode?: string;
    readonly causeCodes?: readonly string[];
}
/** @internal Primitives survive, secret-named keys and everything else do not. */
export declare function sanitizeDetails(details: Readonly<Record<string, unknown>> | undefined): Readonly<Record<string, unknown>> | undefined;
/** @internal */
export declare function extractCauseCode(cause: unknown): string | undefined;
/** @internal The chain the wrapped cause carries, its own code first. */
export declare function extractCauseCodes(cause: unknown): readonly string[];
/** @internal Kept for debugging, invisible to enumeration and serialization. */
export declare function hideCause(error: Error, cause: unknown): void;
