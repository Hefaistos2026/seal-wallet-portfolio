import type { GetEncryptedUtxosByTagsResponse, GetMerkleProofsRequest, GetMerkleProofsResponse, GetNonInclusionProofsRequest, GetNonInclusionProofsResponse, GetRingsByNullifiersRequest, GetRingsByTagsRequest, GetShieldedTransactionsBySignatureRequest, GetShieldedTransactionsBySignatureResponse, GetShieldedTransactionsByTagsResponse, IndexedShieldedTransaction, IndexerContext, GetUserRecordsRequest, GetUserRecordsResponse } from "./types.js";
type WireObject = Record<string, unknown>;
export declare function encodeUserRecordsRequest(value: GetUserRecordsRequest): WireObject;
export declare function decodeUserRecordsResponse(value: unknown): GetUserRecordsResponse;
export declare function object(value: unknown, path: string, fields: readonly string[]): WireObject;
export declare function array<T>(value: unknown, path: string, decode: (item: unknown, itemPath: string) => T): readonly T[];
export declare function wireInteger(value: unknown, path: string, minimum: bigint, maximum: bigint): bigint;
export declare function u16(value: unknown, path: string): number;
/**
 * Every integer this package writes is a JSON number, including the fields
 * `unboundedWireInteger` will read as a decimal string. `spr-indexer-api`
 * serializes with plain serde and installs no string acceptor on its `u64` and
 * `i64` fields, so a quoted integer is a body the Rust side refuses, and
 * `encodeRequest` feeds the body Photon parses. The string form is a reader's
 * tolerance, not a shape we emit, which is why a value past the safe-integer
 * bound is reported here rather than encoded.
 */
export declare function toWireInteger(value: bigint, path: string, minimum: bigint, maximum: bigint): number;
export declare function context(value: unknown, path: string): IndexerContext;
export declare function indexedTransaction(value: unknown, path: string): IndexedShieldedTransaction;
export declare function encodeRingsByTagsRequest(value: GetRingsByTagsRequest): WireObject;
export declare function encodeRingsByNullifiersRequest(value: GetRingsByNullifiersRequest): WireObject;
export declare function encodeShieldedTransactionsBySignatureRequest(value: GetShieldedTransactionsBySignatureRequest): WireObject;
export declare function decodeEncryptedUtxosResponse(value: unknown): GetEncryptedUtxosByTagsResponse;
export declare function decodeShieldedTransactionsResponse(value: unknown): GetShieldedTransactionsByTagsResponse;
export declare function decodeShieldedTransactionsBySignatureResponse(value: unknown): GetShieldedTransactionsBySignatureResponse;
export declare function encodeMerkleProofsRequest(value: GetMerkleProofsRequest): WireObject;
export declare function decodeMerkleProofsResponse(value: unknown): GetMerkleProofsResponse;
export declare function encodeNonInclusionProofsRequest(value: GetNonInclusionProofsRequest): WireObject;
export declare function decodeNonInclusionProofsResponse(value: unknown): GetNonInclusionProofsResponse;
export {};
