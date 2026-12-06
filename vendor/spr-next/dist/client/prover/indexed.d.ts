import type { ExpectedProvingKey } from "../../interface/proving-keys.js";
import { type TreeSlot } from "../../interface/tree-slot.js";
import type { RequestContext } from "../../interface/types.js";
import type { IndexedProofAuthority, IndexedProofInputs, IndexedProofResult, IndexedTree, ProofResolution } from "../ports.js";
import { type InputTree } from "./assembly.js";
import type { Proof } from "./types.js";
export declare function checkIndexedAuthority(value: unknown): asserts value is IndexedProofAuthority;
/** Proves through a key holder the client does not trust, the result bound to `inputs`. */
export declare function proveThroughAuthority(authority: unknown, inputs: IndexedProofInputs, context?: RequestContext): Promise<Readonly<{
    proof: Proof;
    trees: readonly InputTree[];
}>>;
export declare function decodeIndexedInputs(value: unknown): IndexedProofInputs;
/** The `/prove/<key>/indexed` body for a request `decodeIndexedInputs` returned. */
export declare function indexedRequestEnvelope(inputs: IndexedProofInputs, prepared: Readonly<Record<string, unknown>>): Readonly<Record<string, unknown>>;
export declare function parseIndexedResponse(value: unknown, key: ExpectedProvingKey): IndexedProofResult;
/** A tree carries a state root exactly when an input opens a commitment in it. */
export declare function resolvedTrees(inputs: IndexedProofInputs, resolution: ProofResolution): readonly InputTree[];
export declare function contextSlotJson(slot: unknown): Readonly<{
    minContextSlot?: number;
}>;
/** A slot the prover's JSON number carries exactly. */
export declare function checkedContextSlot(slot: unknown): bigint | undefined;
/** The requested trees in order, their slots reproducing the statement the caller authorized. */
export declare function bindResolution(resolution: ProofResolution, requested: readonly IndexedTree[], statement: (slots: readonly TreeSlot[]) => bigint): void;
export declare function opensAt<Kind extends "commitment" | "nullifier">(lookups: readonly Readonly<Record<Kind, Uint8Array | null> & {
    treeSlot: number;
}>[], index: number, kind: Kind): boolean;
