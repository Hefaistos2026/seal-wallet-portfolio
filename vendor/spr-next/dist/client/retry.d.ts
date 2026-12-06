import type { RequestContext } from "../interface/types.js";
import { ClientError, type RetryErrorCause } from "./error.js";
import type { ProofDataSource } from "./ports.js";
export type { RetryErrorCause } from "./error.js";
export interface IndexerPollConfig {
    readonly numRetries: number;
    readonly delayMs: bigint;
    readonly maxDelayMs: bigint;
}
export interface IndexerRpcConfig {
    readonly poll: IndexerPollConfig;
    /**
     * Slot the indexer must have persisted before its answer is accepted.
     * Omitted accepts whatever the indexer currently has.
     *
     * There is deliberately no "wait, but for nothing in particular" state: a
     * freshness requirement is a slot. The previous shape paired a boolean with no
     * target and compared the indexer's block time against `Date.now()`, mixing
     * clock domains so the check could not pass while block time trailed real time.
     */
    readonly requireSlot?: bigint;
}
export declare const DEFAULT_INDEXER_POLL_CONFIG: IndexerPollConfig;
export declare const DEFAULT_INDEXER_RPC_CONFIG: IndexerRpcConfig;
export declare function createIndexerPollConfig(numRetries: number, delayMs: bigint, maxDelayMs: bigint): IndexerPollConfig;
export declare function createIndexerRpcConfig(poll?: IndexerPollConfig, requireSlot?: bigint): IndexerRpcConfig;
/** Require the indexer to have persisted `slot` before answering. */
export declare function atSlot(slot: bigint, poll?: IndexerPollConfig): IndexerRpcConfig;
export declare function validatePollConfig(config: IndexerPollConfig): IndexerPollConfig;
export declare function attempts(config: IndexerPollConfig): number;
export declare function backoff(config: IndexerPollConfig): IterableIterator<bigint>;
export interface PollUntilOptions {
    readonly config?: IndexerPollConfig;
    readonly context?: RequestContext;
    readonly retryErrors?: boolean;
    /**
     * Build the error for an exhausted schedule. Receives the cause of the final
     * attempt, or `undefined` when that attempt answered without a match.
     */
    readonly onTimeout?: (config: IndexerPollConfig, lastCause: RetryErrorCause | undefined) => Error;
}
export declare function pollUntil<T>(request: () => Promise<T>, accept: (response: T) => boolean, options?: PollUntilOptions): Promise<T>;
/**
 * Classify an exhausted poll by how the final attempt went, since that is the
 * freshest evidence of what the indexer is doing now. An attempt that answered
 * without the transaction means the indexer is behind; one that failed means it
 * never answered, which is not a lag report the caller should act on.
 */
export declare function indexerPollTimeout(config: IndexerPollConfig, lastCause: RetryErrorCause | undefined, signature?: string): ClientError;
export declare function withProofDataRetry<T>(source: ProofDataSource, prove: (context?: RequestContext) => Promise<T>, context?: RequestContext): Promise<T>;
/** Refetches correlated chain and indexer state while an indexer projection catches up. */
export declare function waitForProjection<T>(read: (context: RequestContext) => Promise<T>, retryable: ReadonlySet<string>, context?: RequestContext, poll?: IndexerPollConfig, maxWaitMs?: number): Promise<T>;
export declare function retryCause(error: unknown): RetryErrorCause | undefined;
export declare function isRetryable(cause: unknown): cause is ClientError;
