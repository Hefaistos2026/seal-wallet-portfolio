import { X25519PublicKey } from "../keypair/x25519.js";
import { SprApi } from "../api/index.js";
import type { IndexedShieldedTransaction as WireShieldedTransaction } from "../indexer/types.js";
import type { Address, Bytes32, RequestContext, Signature } from "../interface/types.js";
import type { IndexedShieldedTransaction } from "../transaction/instructions/transact.js";
import { ClientError } from "./error.js";
import type { UserRecordsLookup } from "./ports.js";
import { type IndexerRpcConfig } from "./retry.js";
import { type GetByNullifiersRequest, type GetByTagsRequest, type GetEncryptedUtxosByTagsResponse, type GetMerkleProofsResponse, type GetNonInclusionProofsResponse, type GetShieldedTransactionsByNullifiersResponse, type GetShieldedTransactionsBySignatureResponse, type GetShieldedTransactionsByTagsResponse } from "./rpc.js";
export declare class SprIndexer {
    #private;
    constructor(api: SprApi);
    getEncryptedUtxosByTags(request: GetByTagsRequest, config?: IndexerRpcConfig, context?: RequestContext): Promise<GetEncryptedUtxosByTagsResponse>;
    getShieldedTransactionsByTags(request: GetByTagsRequest, config?: IndexerRpcConfig, context?: RequestContext): Promise<GetShieldedTransactionsByTagsResponse>;
    getShieldedTransactionsByNullifiers(request: GetByNullifiersRequest, config?: IndexerRpcConfig, context?: RequestContext): Promise<GetShieldedTransactionsByNullifiersResponse>;
    getUserRecords(owners: readonly Address[], config?: IndexerRpcConfig, context?: RequestContext): Promise<UserRecordsLookup>;
    getShieldedTransactionsBySignature(signature: Signature, config?: IndexerRpcConfig, context?: RequestContext): Promise<GetShieldedTransactionsBySignatureResponse>;
    getMerkleProofs(treeAccount: Address, leaves: readonly Bytes32[], config?: IndexerRpcConfig, context?: RequestContext): Promise<GetMerkleProofsResponse>;
    getNonInclusionProofs(treeAccount: Address, leaves: readonly Bytes32[], config?: IndexerRpcConfig, context?: RequestContext): Promise<GetNonInclusionProofsResponse>;
}
export declare function convertShieldedTransaction(item: WireShieldedTransaction, method: string, path: string): IndexedShieldedTransaction;
export declare function decodeX25519(value: string, method: string, path: string): X25519PublicKey;
export declare function wrapIndexer(cause: unknown, method: string): ClientError;
export declare function invalidResponse(method: string, path: string, expected?: number, actual?: number): ClientError;
