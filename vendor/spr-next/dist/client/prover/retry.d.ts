/** Attempts per prover request, mirroring the Rust client's `PROVE_MAX_ATTEMPTS`. */
export declare const MAX_ATTEMPTS = 3;
/** Wait between attempts, mirroring `PROVE_RETRY_BACKOFF_SECS`. */
export declare const RETRY_DELAY_MS = 2000n;
/** Bound on one attestation request, mirroring `STATUS_POLL_TIMEOUT_SECS`. */
export declare const ATTESTATION_TIMEOUT_MS = 30000;
/** The wait before retrying an attestation answer, `undefined` for a final one. */
export declare function attestationRetryDelayMs(status: number, retryAfter: string | null, nowMs: number): bigint | undefined;
