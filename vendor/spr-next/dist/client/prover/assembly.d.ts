import type { Address, Bytes32, CacheAccess } from "../../interface/types.js";
import { type TreeSlot } from "../../interface/tree-slot.js";
import { SppProofInputs } from "../../transaction/instructions/transact.js";
import { ProofInputUtxo, type ProofOutputUtxo, type TreeId } from "../../transaction/utxo.js";
import type { IndexedProofInputs, PreparedTransferInput } from "../ports.js";
import type { NonInclusionProof, SpendProof } from "../rpc.js";
import type { AssembledTransfer, CircuitUtxo, EddsaOwnerAuthorization, Field, ProverInputs, TransactOwnerAuthorization, TransactOwnerSigner, TransferCircuit, TransferInput, TransferInputs, TransferOutput, TreeSlotFields } from "./types.js";
export declare const STATE_TREE_HEIGHT = 32;
export declare const NULLIFIER_TREE_HEIGHT = 40;
/**
 * Unique Ed25519 and PDA owners of real inputs, address inputs included, then
 * of outputs that carry data, in first-occurrence order; mirrors Rust
 * `owner_signer_pubkeys`. The fee payer gets no special treatment: it is
 * listed only when it is one of those owners. `inCircuitOwner`, the Ed25519
 * key a `confidentialEddsa` proof verifies, is left out: it signs no account,
 * Rust `confidential_eddsa_signer_pk_hashes`.
 */
export declare function ownerSignerAddresses(inputs: readonly ProofInputUtxo[], outputs: readonly ProofOutputUtxo[], inCircuitOwner?: Bytes32): readonly Address[];
/**
 * The message a `confidentialEddsa` owner signs,
 * `sha256(privateTxHash || externalDataHash)` with the external data hash
 * bound to the cache writes; Rust `transact_message_hash`.
 */
export declare function transactMessageDigest(proofInputs: SppProofInputs): Bytes32;
/** `transactMessageDigest` over the statement's field elements. */
export declare function transactMessageDigestOf(privateTxHash: bigint, externalDataHash: bigint): Bytes32;
/**
 * `owner`'s authorization of `proofInputs` for the `confidentialEddsa` rail:
 * its Ed25519 signature over the transact message digest. The owner must
 * hold an Ed25519 key, a PDA cannot sign.
 */
export declare function signTransactMessage(proofInputs: SppProofInputs, owner: TransactOwnerSigner): Promise<EddsaOwnerAuthorization>;
/** Rejects a prepared signature over another digest. */
export declare function authorizeTransactOwner(proofInputs: SppProofInputs, owner: TransactOwnerAuthorization): Promise<EddsaOwnerAuthorization>;
/** Refuses, before the owner signs, a hidden owner spend the anonymous circuit rejects. */
export declare function authorizeHiddenOwner(proofInputs: SppProofInputs, owner: TransactOwnerAuthorization): Promise<EddsaOwnerAuthorization>;
/**
 * Revalidates an authorization at the method boundary and binds it to the
 * statement: the signed digest must be the one these proof inputs hash to.
 */
export declare function checkedAuthorization(authorization: EddsaOwnerAuthorization, expectedDigest: Bytes32): EddsaOwnerAuthorization;
/**
 * The public input hash fields that follow `privateTxHash` on the
 * `confidentialEddsa` rail: the message hash and the verified owner's tagged
 * Solana identity, Rust `EddsaAuthorization::public_fields`.
 */
export declare function eddsaPublicFields(authorization: EddsaOwnerAuthorization): readonly bigint[];
/** Mirrors Rust `AnonymousEddsaAuthorization::public_fields`. */
export declare function anonymousPublicFields(authorization: EddsaOwnerAuthorization, defaultOwnerPublicKeyHash: bigint): readonly bigint[];
/** The tagged identity a Solana signer enters the proof's signer chain as. */
export declare function signerIdentity(address: Address): bigint;
/** The authority rail forbids default ring inputs and outputs. */
export declare function assemble(proofInputs: SppProofInputs, spendProofs: readonly SpendProof[], dummyNullifierProofs?: readonly NonInclusionProof[], circuit?: TransferCircuit): AssembledTransfer;
/** A transfer request for the prover's indexed route, any transfer rail. */
type PreparedTransferRequest = Exclude<IndexedProofInputs, {
    circuit: "merge";
}>;
interface PreparedTransferAssembly {
    readonly inputs: PreparedTransferRequest;
    finish(trees: readonly InputTree[]): Omit<AssembledTransfer, "proverInputs">;
}
export declare function prepareTransfer(proofInputs: SppProofInputs, circuit?: TransferCircuit): PreparedTransferAssembly;
export interface CheckedTransferCache {
    readonly read: Readonly<{
        address: Address;
        treeId: number;
    }> | undefined;
    readonly write: Address | undefined;
    readonly access: CacheAccess;
}
export declare function checkedTransferCache(proofInputs: SppProofInputs): CheckedTransferCache | undefined;
/**
 * One tree a proof opens against: its id, the state root and nullifier root
 * the proofs were taken at, and the root history positions the instruction
 * references.
 */
export interface InputTree {
    readonly treeId: TreeId;
    readonly slot: TreeSlot;
    readonly utxoRootIndex: number;
    readonly nullifierRootIndex: number;
}
export interface PreparedSlots {
    readonly transferInputs: readonly PreparedTransferInput[];
    readonly nullifiers: readonly Bytes32[];
    readonly inputOwnerFields: readonly bigint[];
    /** The input trees in first-use order, at most `MAX_INPUT_TREES` of them. */
    readonly treeIds: readonly TreeId[];
    /** Each input's position in `treeIds`. */
    readonly treeIndexes: readonly number[];
}
export interface AssembledSlots extends PreparedSlots {
    readonly transferInputs: readonly TransferInput[];
    readonly inputTrees: readonly InputTree[];
}
/** The slot's published nullifier enters the statement; compact padding publishes 0. */
export declare function prepareInput(input: ProofInputUtxo, options: Readonly<{
    owner: bigint;
    treeSlot: number;
    nullifier?: Bytes32;
}>): PreparedTransferInput;
export declare function prepareSlots(inputs: readonly ProofInputUtxo[], ownerField: (input: ProofInputUtxo, index: number) => bigint): PreparedSlots;
/**
 * Mirrors Rust `assemble_inputs` and `resolve_input_trees`. Padding is not
 * decided here: a slot with a spend proof is a real spend, a slot without one
 * is a dummy with its own non-inclusion proof.
 *
 * Inputs from different trees may interleave. A tree is opened by a real
 * spend, whose nullifier proof fixes the slot's nullifier root; the first
 * uncached real spend of the tree fixes its state root, and every later input
 * of that tree must open against the same roots and root positions, since the
 * proof publishes one slot per tree and the instruction one root position pair
 * per tree. A tree the cache supplies entirely publishes a zero state root at
 * root position `NO_UTXO_ROOT`. A dummy or cached input has no state proof, so
 * it joins the tree it names and takes the next dummy non-inclusion proof.
 * Compact padding is a dummy that publishes 0 in place of the nullifier its
 * proof is taken for, and it must name the first tree.
 *
 * `ownerField` is the caller's rail: it is the one thing Rust's `OwnerMode`
 * varies, and every rail shares the rest of this loop.
 */
export declare function assembleSlots(proofInputs: SppProofInputs, spendProofs: readonly SpendProof[], dummyNullifierProofs: readonly NonInclusionProof[], ownerField: (input: ProofInputUtxo, index: number) => bigint): AssembledSlots;
export interface CachedInputs {
    readonly cacheTreeId: bigint;
    readonly cacheReadHashChain: bigint;
    readonly cacheReadHashes: readonly bigint[];
    readonly cacheIsCached: readonly bigint[];
    readonly cacheReadIndex: readonly bigint[];
}
export declare function emptyCachedInputs(inputCount: number): CachedInputs;
export declare function cacheProverFields(cachedInputs: CachedInputs): Readonly<{
    cacheTreeId: Field;
    cacheReadHashChain: Field;
    cacheReadHashes: readonly Field[];
    cacheIsCached: readonly Field[];
    cacheReadIndex: readonly Field[];
}>;
interface TransferPublicInputFields extends CachedInputs {
    nullifiers: readonly bigint[];
    outputHashes: readonly bigint[];
    outputTreeId: TreeId;
    privateTxHash: bigint;
    /**
     * The fields a rail inserts right after `privateTxHash`: none on the
     * signer, ring and authority rails, `eddsaPublicFields` on the
     * `confidentialEddsa` rail.
     */
    afterPrivateTxHash?: readonly bigint[];
    externalDataHash: bigint;
    publicSlots: readonly bigint[];
    ringProgramId: bigint;
    signerPublicKeyHashes: readonly bigint[];
    /** The packed dummy policy and per-input tree indexes, `inputFlags`. */
    inputFlags: bigint;
    publishedOutputOwnerPublicKeyHashes: readonly bigint[] | undefined;
}
/**
 * The nullifier, output and output owner chains fold to the right over the
 * circuit width; compact padding contributes zeros, and a published owner
 * vector shorter than the outputs is padded with them.
 */
export declare function transferPublicInputs(input: TransferPublicInputFields): readonly bigint[];
export declare function resolvedPublicInputHash(publicInputs: readonly bigint[], trees: readonly TreeSlot[]): bigint;
export declare function transferPublicInputHash(input: TransferPublicInputFields & {
    readonly treeSlots: readonly TreeSlot[];
}): bigint;
/** The prover-facing encoding of a tree slot. */
export declare function treeSlotFields(slot: TreeSlot): TreeSlotFields;
export declare function createRealInput(input: ProofInputUtxo, proof: SpendProof, ownerPublicKeyHash: bigint, treeSlot?: number): TransferInput;
/**
 * A padding slot with the non-inclusion proof of `input.nullifier()`, the
 * nullifier the circuit derives for it, publishing `nullifier`: that same
 * value for a random dummy, 0 for compact padding, the deterministic dummy
 * nullifier of a merge slot.
 */
export declare function createDummyTransferInput(input: ProofInputUtxo, proof: NonInclusionProof, nullifier?: Bytes32, treeSlot?: number): TransferInput;
/**
 * The output as the prover reads it, hashed under `outputTreeId`. A dummy's
 * published owner field is the tagged Solana identity of its owner tag, the
 * participant the pad names.
 */
export declare function createOutput(output: ProofOutputUtxo, outputTreeId: TreeId): TransferOutput;
export declare function inputCircuitUtxo(input: ProofInputUtxo, dummy?: boolean): CircuitUtxo;
export declare function outputCircuitUtxo(output: ProofOutputUtxo): CircuitUtxo;
/** Refuses a shape or a path length the prover does not take. */
export declare function checkedProverInputs(inputs: TransferInputs): ProverInputs;
export declare function validateSpendProof(input: ProofInputUtxo, proof: SpendProof, index: number): void;
export declare function signedField(value: bigint, name: string): bigint;
export declare function asField(value: bigint): Field;
export declare function asInteger(value: bigint): Field;
export {};
