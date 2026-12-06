import { type Address, type Commitment, type Instruction, type Signature, type Transaction } from "@solana/kit";
import { type MergeTransactInstructionData } from "../interface/instructions/index.js";
import type { Bytes32, RequestContext, TransactInstructionData, TransactProof, TransactWithdrawal } from "../interface/types.js";
import { PreparedMerge } from "../transaction/instructions/builders.js";
import { SppProofInputs, type InputUtxoContext } from "../transaction/instructions/transact.js";
import { type AuthorizedPrivateTransaction, type BlockhashProvider, type ChainReader, type IndexedProofAuthority, type IndexerReader, type KitRpcAccess, type AnonymousRingTransactInput, type MergeAssembler, type MergeCacheTarget, type ProofAuthority, type TransactKeys, type ProofDataSource, type ProofReader, type ProofService, type ProvedMerge, type ProvenAnonymousRingTransact, type ProvenConfidentialEddsaTransact, type ProvenRingTransact, type Prover, type TransactionAssembler, type TransactionConfirmer, type TreeContext, type RingProvingConfig, type UserRecordReader, type UserRecordsLookup } from "./ports.js";
import { type LatestBlockhash, type SolanaRpc, type SolanaRpcSubscriptions } from "./kit.js";
import { type AsyncPollConfig, type ProverHealth, type ProvingKeyReport } from "./prover/client.js";
import { type ProvingKeySet } from "./prover/key-set.js";
import type { ProverTee } from "./prover/tee/session.js";
import type { AttestedProver } from "./prover/tee/verify.js";
import type { TransactOwnerSigner, TransferInputs } from "./prover/types.js";
import { type GetByNullifiersRequest, type GetByTagsRequest, type GetEncryptedUtxosByTagsResponse, type GetMerkleProofsResponse, type GetNonInclusionProofsResponse, type GetShieldedTransactionsByNullifiersResponse, type GetShieldedTransactionsBySignatureResponse, type GetShieldedTransactionsByTagsResponse, type IndexerRpcConfig, type ProgramAccount, type RpcAccount, type SpendProof } from "./rpc.js";
export interface SprClientConfig {
    /**
     * Defaults to `"prover"` for every endpoint, including the Helius gateway.
     * Set `"client"` to fetch proof data in the SDK instead.
     */
    readonly proofDataSource?: ProofDataSource;
    /**
     * Serves the indexer and the prover too, unless either names its own URL.
     * Left out, the whole config falls back to the local validator stack.
     */
    readonly solanaRpcUrl?: string | URL;
    readonly solanaRpcSubscriptionsUrl?: string | URL;
    readonly indexerUrl?: string | URL | undefined;
    readonly proverUrl?: string | URL | undefined;
    /** Sent by the indexer client. A URL that already carries a key needs none. */
    readonly apiKey?: string;
    /**
     * The raw id of the pool tree the client builds against, `DEFAULT_TREE_ID`
     * unless set. Every commitment the client hashes and every proof it requests
     * carries this id.
     */
    readonly treeId?: number;
    /**
     * The pool tree's address. Derived from `treeId` when absent; when both are
     * given they must name the same tree.
     */
    readonly tree?: Address;
    readonly commitment?: Commitment;
    readonly computeUnitLimit?: number;
    /** The whole transaction's fee in lamports, not a price per compute unit. */
    readonly priorityFeeLamports?: bigint;
    readonly indexerConfig?: IndexerRpcConfig;
    readonly proverAsyncPoll?: AsyncPollConfig;
    /**
     * Encrypts every prover call to a prover that attests to the supplied policy.
     * Required for every remote prover; only loopback development permits plaintext.
     */
    readonly proverTee?: ProverTee;
    /**
     * Prove with this runtime key set, from `fetchProvingKeySet`, instead of
     * the SDK's pinned keys. Requires `proofDataSource: "client"`: the indexed
     * route proves against the prover's own keys.
     */
    readonly provingKeys?: ProvingKeySet;
    /**
     * Sends every HTTP request the client makes: Solana RPC, indexer and prover.
     * `solanaRpcSubscriptions` connects over a WebSocket instead.
     */
    readonly fetch?: typeof globalThis.fetch;
    /**
     * Permit plain http to non-loopback indexer and prover URLs.
     *
     * Plain http exposes which UTXOs an identity owns, set it only on a private network.
     */
    readonly allowInsecureHttp?: boolean;
}
export type { AuthorizedPrivateTransaction, ProofAuthority, ProofService, ProvedMerge, WalletKeys, } from "./ports.js";
export declare class SprClient implements ChainReader, BlockhashProvider, IndexerReader, ProofReader, Prover, TransactionConfirmer, KitRpcAccess, TreeContext, TransactionAssembler, MergeAssembler, UserRecordReader {
    #private;
    readonly tree: Address;
    readonly treeId: number;
    readonly solanaRpc: SolanaRpc;
    readonly solanaRpcSubscriptions: SolanaRpcSubscriptions;
    readonly commitment: Commitment;
    /** The prover server, for a `LocalKeys` to forward completed inputs to. */
    readonly proofService: ProofService & IndexedProofAuthority;
    constructor(input: SprClientConfig);
    get indexerConfig(): IndexerRpcConfig;
    getAccount(address: Address, context?: RequestContext): Promise<RpcAccount | undefined>;
    /** Every account of one program, as Rust's `Rpc::get_program_accounts`. */
    getProgramAccounts(programId: Address, context?: RequestContext): Promise<readonly ProgramAccount[]>;
    getMultipleAccounts(addresses: readonly Address[], context?: RequestContext): Promise<readonly (RpcAccount | undefined)[]>;
    getBalance(address: Address, context?: RequestContext): Promise<bigint>;
    getLatestBlockhash(context?: RequestContext): Promise<LatestBlockhash>;
    getSlot(context?: RequestContext): Promise<bigint>;
    getEncryptedUtxosByTags(request: GetByTagsRequest, config?: IndexerRpcConfig, context?: RequestContext): Promise<GetEncryptedUtxosByTagsResponse>;
    getShieldedTransactionsByTags(request: GetByTagsRequest, config?: IndexerRpcConfig, context?: RequestContext): Promise<GetShieldedTransactionsByTagsResponse>;
    getShieldedTransactionsByNullifiers(request: GetByNullifiersRequest, config?: IndexerRpcConfig, context?: RequestContext): Promise<GetShieldedTransactionsByNullifiersResponse>;
    getShieldedTransactionsBySignature(signature: Signature, config?: IndexerRpcConfig, context?: RequestContext): Promise<GetShieldedTransactionsBySignatureResponse>;
    /**
     * Wait until Solana confirms the transaction and Photon has indexed a Rings
     * event for it.
     *
     * Confirming first turns a transaction that failed on chain into a chain
     * error, instead of an indexer timeout that blames the wrong subsystem.
     */
    confirmPrivateTransaction(signature: Signature, config?: IndexerRpcConfig, context?: RequestContext): Promise<void>;
    /**
     * Poll the RPC until the signature reaches this client's commitment; returns
     * the slot the transaction landed in, ready for `atSlot` freshness gates.
     */
    confirmTransaction(signature: Signature, config?: IndexerRpcConfig, context?: RequestContext): Promise<bigint>;
    getMerkleProofs(treeAccount: Address, leaves: readonly Bytes32[], config?: IndexerRpcConfig, context?: RequestContext): Promise<GetMerkleProofsResponse>;
    getNonInclusionProofs(treeAccount: Address, leaves: readonly Bytes32[], config?: IndexerRpcConfig, context?: RequestContext): Promise<GetNonInclusionProofsResponse>;
    getUserRecords(owners: readonly Address[], config?: IndexerRpcConfig, context?: RequestContext): Promise<UserRecordsLookup>;
    getInputMerkleProofs(inputUtxoCommitments: readonly InputUtxoContext[], config?: IndexerRpcConfig, context?: RequestContext): Promise<readonly SpendProof[]>;
    proveTransact(proofInputs: SppProofInputs, keys: TransactKeys, config?: IndexerRpcConfig, context?: RequestContext): Promise<TransactInstructionData>;
    proveConfidentialEddsaTransact(proofInputs: SppProofInputs, owner: TransactOwnerSigner, keys: ProofAuthority, config?: IndexerRpcConfig, context?: RequestContext): Promise<ProvenConfidentialEddsaTransact>;
    proveRingTransact(proofInputs: SppProofInputs, ringProgramId: Address, keys: ProofAuthority, config?: RingProvingConfig, context?: RequestContext): Promise<ProvenRingTransact>;
    proveAnonymousRingTransact(input: AnonymousRingTransactInput, context?: RequestContext): Promise<ProvenAnonymousRingTransact>;
    proverHealth(context?: RequestContext): Promise<ProverHealth>;
    /** See `ProverClient.checkProvingKeys`: run it before the first proof. */
    checkProverProvingKeys(context?: RequestContext): Promise<ProvingKeyReport>;
    /**
     * The prover's runtime key set, read over the channel `proverTee` attests
     * and encrypts. Pass it as `provingKeys` to prove with it. See
     * `ProverClient.fetchProvingKeySet`.
     */
    fetchProvingKeySet(context?: RequestContext): Promise<ProvingKeySet>;
    /** Attests the prover now against `proverTee`. */
    attestProver(context?: RequestContext): Promise<AttestedProver>;
    get proofDataSource(): ProofDataSource;
    proveRingAuthorityTransact(proofInputs: SppProofInputs, ringProgramId: Address, keys: ProofAuthority, context?: RequestContext, outputTree?: TreeContext): Promise<ProvenRingTransact>;
    proveTransferInputs(inputs: TransferInputs, context?: RequestContext): Promise<TransactProof>;
    proveMerge(input: Readonly<{
        prepared: PreparedMerge;
        keys: ProofAuthority;
        cache?: MergeCacheTarget;
    }>, context?: RequestContext): Promise<ProvedMerge>;
    assembleAuthorizedMergeTransaction(input: Readonly<{
        proved: ProvedMerge;
        feePayer: Address;
        userRecord: Address;
    }>, context?: RequestContext): Promise<Transaction>;
    assembleAuthorizedPrivateTransaction(input: Readonly<{
        authorized: AuthorizedPrivateTransaction;
        feePayer: Address;
        keys: ProofAuthority;
        owner?: TransactOwnerSigner;
    }>, context?: RequestContext): Promise<Transaction>;
}
/** Mirrors Rust `MERGE_CU_LIMIT`. */
export declare const MERGE_TRANSACT_COMPUTE_UNIT_LIMIT = 1400000;
export declare function buildUnsignedTransaction(input: Readonly<{
    computeUnitLimit: number;
    priorityFeeLamports?: bigint;
    feePayer: Address;
    inputTree: Address;
    outputTree: Address;
    /**
     * The Ed25519 and PDA owners of inputs and of outputs that carry data, in
     * signer-vector order, the fee payer too when it is one of them.
     */
    ownerSigners: readonly Address[];
    setupInstructions?: readonly Instruction[];
    withdrawal?: TransactWithdrawal;
    data: TransactInstructionData;
    lifetime: LatestBlockhash;
}>): Promise<Transaction>;
export declare function buildUnsignedMergeTransaction(input: Readonly<{
    tree: Address;
    feePayer: Address;
    userRecord: Address;
    lifetime: LatestBlockhash;
    priorityFeeLamports?: bigint;
    data: MergeTransactInstructionData;
}>): Promise<Transaction>;
