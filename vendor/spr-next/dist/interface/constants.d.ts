/**
 * Fixed layout parameters of the merge instruction data, mirroring
 * `program-libs/interface/src/instruction/instruction_data/merge_transact.rs`.
 * Kept in a leaf module so the codecs can enforce them without importing the
 * package root, which imports the codecs.
 */
/** Input slots of the middle merge proof, the width an automatic merge sweeps. */
export declare const MERGE_INPUT_COUNT = 24;
export declare const MAX_MERGE_INPUTS = 52;
export declare const MERGE_SUPPORTED_INPUT_COUNTS: readonly number[];
/** The narrowest merge proof holding `realInputs`, undefined above `MAX_MERGE_INPUTS`. */
export declare function mergePaddedInputCount(realInputs: number): number | undefined;
