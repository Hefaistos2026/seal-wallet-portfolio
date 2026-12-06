import { type KeypairErrorCode } from "../keypair/error.js";
import { type TransactionErrorCode } from "../transaction/error.js";
type NoDetails = undefined;
type IndexDetails = Readonly<{
    index: number;
}>;
type CountDetails = Readonly<{
    got: number;
    expected: number;
}>;
type MethodDetails = Readonly<{
    method: string;
}>;
export type HasherErrorCode = "InvalidNumFields" | "EmptyInput" | "NotInitialized" | "InvalidInputLength" | "Poseidon";
export declare const CANONICAL_CLIENT_ERROR_CODES: readonly ["CLIENT_KEYPAIR", "CLIENT_TRANSACTION", "CLIENT_HASHER", "CLIENT_FEE_PAYER_MISMATCH", "CLIENT_TREE_MISMATCH", "CLIENT_NO_INPUTS", "CLIENT_MERGE_SIGNING_KEY_MISMATCH", "CLIENT_MERGE_NULLIFIER_KEY_MISMATCH", "CLIENT_MERGE_TREE_MISMATCH", "CLIENT_FIELD_TOO_LONG", "CLIENT_PROVER_SERVER", "CLIENT_PROOF_PARSE", "CLIENT_PROVING_KEY_MISMATCH", "CLIENT_PROVING_KEY_MISSING", "CLIENT_PROVER_PROVING_KEYS_MISMATCH", "CLIENT_MISSING_INPUT_MERKLE_PROOF", "CLIENT_INCOMPLETE_INPUT_PROOFS", "CLIENT_STATE_PROOF_LEAF_MISMATCH", "CLIENT_STATE_PROOF_TREE_MISMATCH", "CLIENT_NULLIFIER_PROOF_LEAF_MISMATCH", "CLIENT_NULLIFIER_PROOF_TREE_MISMATCH", "CLIENT_MISSING_OUTPUT", "CLIENT_RPC", "CLIENT_INDEXER", "CLIENT_UNSUPPORTED_RPC_METHOD", "CLIENT_INDEXER_TIMEOUT", "CLIENT_INDEXER_NOT_CAUGHT_UP", "CLIENT_INDEXER_PROOF_DATA_NOT_READY", "CLIENT_PROVER_INDEXER_UNCONFIGURED", "CLIENT_POLL_TIMED_OUT", "CLIENT_PROOF_PATH_LENGTH", "CLIENT_PROOF_INPUT_COUNT_MISMATCH", "CLIENT_ADDRESS_INPUT_UNSUPPORTED"];
export type CanonicalClientErrorCode = (typeof CANONICAL_CLIENT_ERROR_CODES)[number];
export interface ClientErrorDetailsMap {
    readonly CLIENT_INDEXER_PROOF_DATA_NOT_READY: NoDetails;
    readonly CLIENT_PROVER_INDEXER_UNCONFIGURED: NoDetails;
    readonly CLIENT_KEYPAIR: Readonly<{
        code: KeypairErrorCode;
    }>;
    readonly CLIENT_TRANSACTION: Readonly<{
        code: TransactionErrorCode;
    }>;
    readonly CLIENT_HASHER: Readonly<{
        code: HasherErrorCode;
    }>;
    readonly CLIENT_FEE_PAYER_MISMATCH: NoDetails;
    readonly CLIENT_TREE_MISMATCH: Readonly<{
        transactionTree: string;
        clientTree: string;
    }>;
    readonly CLIENT_NO_INPUTS: NoDetails;
    readonly CLIENT_MERGE_SIGNING_KEY_MISMATCH: NoDetails;
    readonly CLIENT_MERGE_NULLIFIER_KEY_MISMATCH: NoDetails;
    readonly CLIENT_MERGE_TREE_MISMATCH: Readonly<{
        proofTree: string;
        submitTree: string;
    }>;
    readonly CLIENT_FIELD_TOO_LONG: Readonly<{
        field?: string;
        actual?: number;
        maximum?: number;
    }> | undefined;
    readonly CLIENT_PROVER_SERVER: Readonly<{
        method?: string;
        status?: number | "failed";
        reason?: string;
    }>;
    readonly CLIENT_PROOF_PARSE: Readonly<{
        path?: string;
        reason?: string;
    }>;
    /** The prover proved with another proving key than the verifying key pins. */
    readonly CLIENT_PROVING_KEY_MISMATCH: Readonly<{
        keyName: string;
        expectedSha256: string;
        reportedSha256: string;
    }>;
    /** The prover did not report which proving key it used. */
    readonly CLIENT_PROVING_KEY_MISSING: Readonly<{
        keyName: string;
    }>;
    /** `/proving-keys` pins other digests than the verifying keys; comma-separated names. */
    readonly CLIENT_PROVER_PROVING_KEYS_MISMATCH: Readonly<{
        keyNames: string;
    }>;
    readonly CLIENT_MISSING_INPUT_MERKLE_PROOF: IndexDetails;
    readonly CLIENT_INCOMPLETE_INPUT_PROOFS: Readonly<{
        expected: number;
        state: number;
        nullifier: number;
    }>;
    readonly CLIENT_STATE_PROOF_LEAF_MISMATCH: IndexDetails;
    readonly CLIENT_STATE_PROOF_TREE_MISMATCH: IndexDetails;
    readonly CLIENT_NULLIFIER_PROOF_LEAF_MISMATCH: IndexDetails;
    readonly CLIENT_NULLIFIER_PROOF_TREE_MISMATCH: IndexDetails;
    readonly CLIENT_MISSING_OUTPUT: NoDetails;
    readonly CLIENT_RPC: Readonly<{
        method?: string;
        reason?: string;
    }>;
    /** Carries no response text: an indexer body can hold caller data. */
    readonly CLIENT_INDEXER: Readonly<{
        method: string;
        retryable: boolean;
    }>;
    /** Indexer response exceeded the client's 10 MiB ceiling or Photon's (`-32008`). */
    readonly CLIENT_INDEXER_RESPONSE_TOO_LARGE: MethodDetails;
    readonly CLIENT_UNSUPPORTED_RPC_METHOD: MethodDetails;
    readonly CLIENT_INDEXER_TIMEOUT: Readonly<{
        signature?: string;
        expectedTags?: number;
        attempts?: number;
    }> | undefined;
    readonly CLIENT_INDEXER_NOT_CAUGHT_UP: Readonly<{
        target: string;
        latest: string;
        attempts: number;
    }>;
    readonly CLIENT_POLL_TIMED_OUT: Readonly<{
        attempts: number;
        lastCause?: RetryErrorCause;
    }>;
    readonly CLIENT_PROOF_PATH_LENGTH: Readonly<{
        got: number;
        expected: number;
        index?: number;
        kind?: "state" | "nullifier";
    }>;
    readonly CLIENT_PROOF_INPUT_COUNT_MISMATCH: CountDetails;
    /** An address input reached the ring authority or merge rail, which have no address slot. */
    readonly CLIENT_ADDRESS_INPUT_UNSUPPORTED: IndexDetails;
    /** A prover request carries an address slot that is padding, cached, keyed or state-proved. */
    readonly CLIENT_INVALID_ADDRESS_INPUT: IndexDetails;
    readonly CLIENT_INVALID_CONFIG: Readonly<{
        field?: string;
    }> | undefined;
    readonly CLIENT_UNEXPECTED: NoDetails;
    readonly CLIENT_INVALID_INTEGER: Readonly<{
        field?: string;
        length?: number;
    }> | undefined;
    readonly CLIENT_INVALID_INPUT_CONTEXT: Readonly<{
        index?: number;
    }> | undefined;
    readonly CLIENT_INVALID_PROOF_INPUTS: NoDetails;
    readonly CLIENT_INVALID_MERGE: NoDetails;
    readonly CLIENT_MERGE_OUTPUT_MISMATCH: NoDetails;
    readonly CLIENT_INVALID_TRANSACTION: NoDetails;
    readonly CLIENT_TRANSACTION_ASSEMBLY: NoDetails;
    readonly CLIENT_INTENT_MISMATCH: Readonly<{
        field: string;
    }>;
    readonly CLIENT_INVALID_LENGTH: Readonly<{
        field: string;
        expected: number;
        actual: number;
    }>;
    readonly CLIENT_INVALID_FIELD: Readonly<{
        field: string;
    }>;
    readonly CLIENT_INVALID_BASE58: Readonly<{
        field?: string;
        expectedLength?: number;
        actualLength?: number;
    }> | undefined;
    readonly CLIENT_INVALID_BASE64: Readonly<{
        field: string;
    }>;
    readonly CLIENT_INVALID_CONTEXT: Readonly<{
        field: string;
        method: string;
    }>;
    readonly CLIENT_ABORTED: Readonly<{
        method?: string;
        retryable?: boolean;
    }> | undefined;
    readonly CLIENT_TIMEOUT: Readonly<{
        method: string;
        retryable: boolean;
    }>;
    readonly CLIENT_REQUEST: Readonly<{
        method: string;
        retryable: boolean;
    }>;
    readonly CLIENT_INVALID_POLL_CONFIG: Readonly<{
        field: string;
        value?: string;
    }>;
    readonly CLIENT_INVALID_INDEXER: Readonly<{
        field: string;
    }>;
    readonly CLIENT_PROOF_POINT: Readonly<{
        field: string;
    }>;
    readonly CLIENT_PROOF_TREE_MISMATCH: IndexDetails;
    /** Two inputs of one proof open against different state roots or root positions. */
    readonly CLIENT_INPUT_TREE_ROOT_MISMATCH: IndexDetails;
    /** An input names a tree slot past the last one a proof publishes. */
    readonly CLIENT_INPUT_TREE_INDEX_RANGE: Readonly<{
        index: number;
        treeIndex: number;
        max: number;
    }>;
    /** A dummy input names a tree no real input of the proof opens. */
    readonly CLIENT_INPUT_TREE_UNRESOLVED: IndexDetails;
    /** The inputs span more trees than one proof publishes slots for. */
    readonly CLIENT_TOO_MANY_INPUT_TREES: Readonly<{
        got: number;
        max: number;
    }>;
    /** Two inputs of one proof open against different nullifier roots or root positions. */
    readonly CLIENT_NULLIFIER_ROOT_MISMATCH: IndexDetails;
    /** An output blinding is not the one the circuit derives for its slot. */
    readonly CLIENT_OUTPUT_BLINDING_MISMATCH: IndexDetails;
    /** An anonymous ring proof has no input of the hidden owner. */
    readonly CLIENT_ANONYMOUS_WITHOUT_HIDDEN_INPUT: NoDetails;
    /** The hidden owner spends a default-ring and a ring UTXO in one proof. */
    readonly CLIENT_ANONYMOUS_MIXED_RING_SPEND: NoDetails;
    /** A published output owner names the hidden owner of a ring spend. */
    readonly CLIENT_ANONYMOUS_PUBLISHED_OWNER: IndexDetails;
    /** The proof inputs were built for another output tree than the client's. */
    readonly CLIENT_TREE_ID_MISMATCH: Readonly<{
        expected: number;
        actual: number;
    }>;
    readonly CLIENT_INVALID_MERGE_OUTPUT: NoDetails;
    readonly CLIENT_INVALID_MERGE_SHAPE: Readonly<{
        expected: number;
        actual: number;
    }>;
    readonly CLIENT_INVALID_CACHE_ACCESS: Readonly<{
        field: string;
        index?: number;
    }>;
    readonly CLIENT_DUPLICATE_CACHE_READ_SLOT: Readonly<{
        index: number;
        slot: number;
    }>;
    readonly CLIENT_CACHE_READ_TREE_MISMATCH: Readonly<{
        index: number;
        treeId: number;
        cacheTreeId: number;
    }>;
    readonly CLIENT_CACHED_INPUT_WITHOUT_READ_CACHE: Readonly<{
        index: number;
    }>;
    readonly CLIENT_UNUSED_READ_CACHE: NoDetails;
    readonly CLIENT_CACHE_WRITE_SLOT_OUT_OF_RANGE: Readonly<{
        index: number;
        slot: number;
    }>;
    readonly CLIENT_DUPLICATE_CACHE_WRITE_SLOT: Readonly<{
        index: number;
        slot: number;
    }>;
    readonly CLIENT_CACHED_OUTPUT_WITHOUT_WRITE_CACHE: Readonly<{
        index: number;
    }>;
    readonly CLIENT_CACHED_DUMMY_OUTPUT: Readonly<{
        index: number;
    }>;
    readonly CLIENT_UNUSED_WRITE_CACHE: NoDetails;
    readonly CLIENT_PROVER_INPUT: NoDetails;
    readonly CLIENT_MISSING_NULLIFIER_SECRET: NoDetails;
    readonly CLIENT_INVALID_PROOF_AUTHORITY: NoDetails;
    readonly CLIENT_PROVER_REQUEST: Readonly<{
        method: string;
        attempts: number;
    }>;
    readonly CLIENT_PROVER_HTTP: Readonly<{
        method: string;
        status?: number;
        attempts?: number;
        /** The prover's own error code and message, when it sent them. */
        reason?: string;
    }>;
    readonly CLIENT_PROVER_JOB: MethodDetails;
    readonly CLIENT_PROVER_TIMEOUT: Readonly<{
        method: string;
        jobId: string;
        timeoutMs: number;
    }>;
    readonly CLIENT_PROVER_RESPONSE_TOO_LARGE: NoDetails;
    readonly CLIENT_PROVER_TEXT: NoDetails;
    readonly CLIENT_PROVER_JSON: NoDetails;
    readonly CLIENT_PROVER_TEE_ATTESTATION: Readonly<{
        check: string;
    }>;
    readonly CLIENT_PROVER_TEE_ENCRYPTION: Readonly<{
        check: string;
    }>;
    /**
     * A runtime proving key set was refused: `attestation_required`,
     * `unavailable`, `runtime_missing`, `incompatible`, `source_mismatch`,
     * `malformed`, `unsupported_circuit` or `indexed_proving_unsupported`.
     */
    readonly CLIENT_PROVING_KEY_SET: Readonly<{
        check: string;
    }>;
    readonly CLIENT_INVALID_RPC_RESPONSE: Readonly<{
        path?: string;
        method?: string;
        expected?: number;
        actual?: number;
    }>;
}
export type ClientErrorCode = keyof ClientErrorDetailsMap;
export type ClientErrorDetails<Code extends ClientErrorCode = ClientErrorCode> = ClientErrorDetailsMap[Code];
export declare const TYPESCRIPT_CLIENT_ERROR_CODES: readonly ["CLIENT_INVALID_CONFIG", "CLIENT_UNEXPECTED", "CLIENT_INVALID_INTEGER", "CLIENT_INVALID_INPUT_CONTEXT", "CLIENT_INVALID_PROOF_INPUTS", "CLIENT_INVALID_ADDRESS_INPUT", "CLIENT_INVALID_MERGE", "CLIENT_MERGE_OUTPUT_MISMATCH", "CLIENT_INVALID_TRANSACTION", "CLIENT_TRANSACTION_ASSEMBLY", "CLIENT_INTENT_MISMATCH", "CLIENT_INVALID_LENGTH", "CLIENT_INVALID_FIELD", "CLIENT_INVALID_BASE58", "CLIENT_INVALID_BASE64", "CLIENT_INVALID_CONTEXT", "CLIENT_ABORTED", "CLIENT_TIMEOUT", "CLIENT_REQUEST", "CLIENT_INVALID_POLL_CONFIG", "CLIENT_INVALID_INDEXER", "CLIENT_INDEXER_RESPONSE_TOO_LARGE", "CLIENT_PROOF_POINT", "CLIENT_PROOF_TREE_MISMATCH", "CLIENT_INPUT_TREE_ROOT_MISMATCH", "CLIENT_INPUT_TREE_INDEX_RANGE", "CLIENT_INPUT_TREE_UNRESOLVED", "CLIENT_TOO_MANY_INPUT_TREES", "CLIENT_NULLIFIER_ROOT_MISMATCH", "CLIENT_OUTPUT_BLINDING_MISMATCH", "CLIENT_ANONYMOUS_WITHOUT_HIDDEN_INPUT", "CLIENT_ANONYMOUS_MIXED_RING_SPEND", "CLIENT_ANONYMOUS_PUBLISHED_OWNER", "CLIENT_TREE_ID_MISMATCH", "CLIENT_INVALID_MERGE_OUTPUT", "CLIENT_INVALID_MERGE_SHAPE", "CLIENT_INVALID_CACHE_ACCESS", "CLIENT_DUPLICATE_CACHE_READ_SLOT", "CLIENT_CACHE_READ_TREE_MISMATCH", "CLIENT_CACHED_INPUT_WITHOUT_READ_CACHE", "CLIENT_UNUSED_READ_CACHE", "CLIENT_CACHE_WRITE_SLOT_OUT_OF_RANGE", "CLIENT_DUPLICATE_CACHE_WRITE_SLOT", "CLIENT_CACHED_OUTPUT_WITHOUT_WRITE_CACHE", "CLIENT_CACHED_DUMMY_OUTPUT", "CLIENT_UNUSED_WRITE_CACHE", "CLIENT_PROVER_INPUT", "CLIENT_MISSING_NULLIFIER_SECRET", "CLIENT_INVALID_PROOF_AUTHORITY", "CLIENT_PROVER_REQUEST", "CLIENT_PROVER_HTTP", "CLIENT_PROVER_JOB", "CLIENT_PROVER_TIMEOUT", "CLIENT_PROVER_RESPONSE_TOO_LARGE", "CLIENT_PROVER_TEXT", "CLIENT_PROVER_JSON", "CLIENT_PROVER_TEE_ATTESTATION", "CLIENT_PROVER_TEE_ENCRYPTION", "CLIENT_PROVING_KEY_SET", "CLIENT_INVALID_RPC_RESPONSE"];
/** The three transient causes Rust's `RetryErrorCause` can hold. */
export type RetryErrorCause = Readonly<{
    category: "rpc" | "indexer" | "indexerTimeout";
}>;
export type ClientErrorCause = Readonly<{
    category: "client";
    code: ClientErrorCode;
}> | Readonly<{
    category: "keypair";
    code: KeypairErrorCode;
    details?: Readonly<Record<string, unknown>>;
}> | Readonly<{
    category: "transaction";
    code: TransactionErrorCode;
    details?: Readonly<Record<string, unknown>>;
}> | Readonly<{
    category: "hasher";
    code: HasherErrorCode;
}> | RetryErrorCause | Readonly<{
    category: "external";
    code?: string;
}>;
type ClientErrorOptions<Code extends ClientErrorCode> = Readonly<{
    details?: Exclude<ClientErrorDetails<Code>, undefined>;
    cause?: unknown;
}>;
type ClientErrorArguments<Code extends ClientErrorCode> = undefined extends ClientErrorDetails<Code> ? readonly [options?: ClientErrorOptions<Code>] : readonly [
    options: Readonly<{
        details: ClientErrorDetails<Code>;
        cause?: unknown;
    }>
];
export declare class ClientError<Code extends ClientErrorCode = ClientErrorCode> extends Error {
    readonly code: Code;
    readonly details: ClientErrorDetails<Code> | undefined;
    readonly cause: ClientErrorCause | undefined;
    constructor(code: Code, ...[options]: ClientErrorArguments<Code>);
}
export declare function fromClientCause(cause: unknown): ClientError;
export declare function hasherError(code: HasherErrorCode, cause?: unknown): ClientError;
export declare function isClientError(value: unknown): value is ClientError;
export {};
