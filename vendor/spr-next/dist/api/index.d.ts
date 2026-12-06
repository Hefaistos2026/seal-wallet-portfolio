import type { RequestContext } from "../interface/types.js";
import type { GetEncryptedUtxosByTagsResponse, GetMerkleProofsRequest, GetMerkleProofsResponse, GetNonInclusionProofsRequest, GetNonInclusionProofsResponse, GetRingsByNullifiersRequest, GetRingsByTagsRequest, GetShieldedTransactionsByNullifiersResponse, GetShieldedTransactionsBySignatureRequest, GetShieldedTransactionsBySignatureResponse, GetShieldedTransactionsByTagsResponse, GetUserRecordsRequest, GetUserRecordsResponse } from "../indexer/types.js";
import { type MethodDescriptor } from "../indexer/methods/index.js";
export declare class ApiError extends Error {
    readonly code: `API_${string}`;
    readonly details?: Readonly<Record<string, unknown>>;
    readonly cause?: unknown;
    constructor(code: `API_${string}`, message: string, options?: Readonly<{
        details?: Readonly<Record<string, unknown>>;
        cause?: unknown;
    }>);
}
export interface SprApiConfig {
    readonly url: URL | string;
    readonly apiKey?: string;
    readonly fetch?: typeof globalThis.fetch;
}
export declare class SprApi {
    #private;
    constructor(config: SprApiConfig);
    getEncryptedUtxosByTags(request: GetRingsByTagsRequest, context?: RequestContext): Promise<GetEncryptedUtxosByTagsResponse>;
    getShieldedTransactionsByTags(request: GetRingsByTagsRequest, context?: RequestContext): Promise<GetShieldedTransactionsByTagsResponse>;
    getShieldedTransactionsByNullifiers(request: GetRingsByNullifiersRequest, context?: RequestContext): Promise<GetShieldedTransactionsByNullifiersResponse>;
    getShieldedTransactionsBySignature(request: GetShieldedTransactionsBySignatureRequest, context?: RequestContext): Promise<GetShieldedTransactionsBySignatureResponse>;
    getMerkleProofs(request: GetMerkleProofsRequest, context?: RequestContext): Promise<GetMerkleProofsResponse>;
    getNonInclusionProofs(request: GetNonInclusionProofsRequest, context?: RequestContext): Promise<GetNonInclusionProofsResponse>;
    getUserRecords(request: GetUserRecordsRequest, context?: RequestContext): Promise<GetUserRecordsResponse>;
    call<Request, Response>(descriptor: MethodDescriptor<Request, Response>, request: Request, context?: RequestContext): Promise<Response>;
}
