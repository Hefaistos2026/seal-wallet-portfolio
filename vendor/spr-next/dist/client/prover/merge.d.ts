import type { Address, Bytes32, MergeTransactInstructionData, RequestContext } from "../../interface/types.js";
import { type TreeSlot } from "../../interface/tree-slot.js";
import { PreparedMerge } from "../../transaction/instructions/builders.js";
import type { TreeId } from "../../transaction/utxo.js";
import type { MergeCacheTarget, ProofReader, IndexedProofInputs, PreparedMergeInputs } from "../ports.js";
import type { NonInclusionProof, SpendProof } from "../rpc.js";
import type { MergeInputs } from "./types.js";
export interface MergeAssembly {
    readonly proverInputs: MergeInputs;
    readonly expiryUnixTs: bigint;
    readonly outputHash: Bytes32;
    readonly nullifiers: readonly Bytes32[];
    readonly utxoTreeRootIndex: number;
    readonly nullifierTreeRootIndex: number;
    readonly privateTxHash: Bytes32;
    readonly publicInputHash: Bytes32;
    readonly externalDataHash: Bytes32;
    readonly cacheSlot?: number;
    instructionData(proof: MergeTransactInstructionData["proof"]): MergeTransactInstructionData;
}
export declare function assembleMerge(prepared: PreparedMerge, indexer: Pick<ProofReader, "getInputMerkleProofs" | "getNonInclusionProofs">, tree: Address, context?: RequestContext, cache?: MergeCacheTarget): Promise<MergeAssembly>;
export declare function assembleMergeWithProofs(prepared: PreparedMerge, proofs: readonly SpendProof[], tree: Address, dummyNullifierProofs?: readonly NonInclusionProof[], cache?: MergeCacheTarget): MergeAssembly;
/** The one tree slot a merge opens against, and the root positions its instruction references. */
interface MergeInputTree {
    readonly slot: TreeSlot;
    readonly utxoRootIndex: number;
    readonly nullifierRootIndex: number;
}
interface MergePublicInputFields {
    /** One per circuit slot, 0 for compact padding. */
    readonly nullifiers: readonly bigint[];
    readonly outputHash: bigint;
    readonly outputTreeId: TreeId;
    readonly privateTxHash: bigint;
    readonly externalDataHash: bigint;
    readonly binding: MergePublicInputBinding;
}
/**
 * What follows the shared seven-element prefix. A default merge binds the
 * owner's signing and nullifier public keys and its PoseidonCtrV1 output
 * ciphertext (the salt as a field element, then the three elements). A ring
 * merge binds the output ring data hash and the ring program id only: SPP
 * publishes its ciphertext unverified.
 */
type MergePublicInputBinding = Readonly<{
    kind: "default";
    ownerPublicKeyHash: bigint;
    nullifierPublicKey: bigint;
    outputCiphertextSalt: bigint;
    outputCiphertext: readonly [bigint, bigint, bigint];
}> | Readonly<{
    kind: "ring";
    outputRingDataHash: bigint;
    ringProgramId: bigint;
}>;
/**
 * The merge public inputs without the tree slots, which
 * `resolvedPublicInputHash` inserts. The nullifier chain folds to the right
 * over the circuit width; the 1 is the dummy-input policy merge always
 * publishes; the binding follows. Mirrors the element order of Rust
 * `MergeProver::build`.
 */
export declare function mergePublicInputs(input: MergePublicInputFields): readonly bigint[];
interface PreparedMergeAssembly {
    readonly inputs: IndexedProofInputs & {
        readonly circuit: "merge";
        readonly payload: PreparedMergeInputs;
    };
    finish(tree: MergeInputTree): Omit<MergeAssembly, "proverInputs">;
}
export declare function prepareMerge(prepared: PreparedMerge, tree: Address, cacheTarget?: MergeCacheTarget): PreparedMergeAssembly;
export {};
