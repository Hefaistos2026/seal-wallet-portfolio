import type { Bytes32 } from "./types.js";
/**
 * Tree slots a transact or merge proof carries in its public inputs. Every
 * proof publishes exactly this many `(id, utxo_root, nullifier_root)` slots;
 * an unused slot is all zero and sits after the used ones. Mirrors Rust
 * `spr_interface::INPUT_TREES`.
 */
export declare const INPUT_TREES = 5;
/** Maximum trees one transact may spend from; mirrors Rust `MAX_INPUT_TREES`. */
export declare const MAX_INPUT_TREES = 2;
export declare const NO_UTXO_ROOT = 65535;
/**
 * The tree id the SDK hashes under until the tree id is read from the tree
 * account. The protocol has one live tree today and it carries id 0, so
 * every wallet, sync, and builder path passes this constant.
 *
 * TODO(tree-id): resolve the tree id from the tree account.
 */
export declare const DEFAULT_TREE_ID = 0;
/** One public tree slot: the raw `u16` tree id with the roots the proof opens against. */
export interface TreeSlot {
    readonly id: number;
    readonly utxoRoot: Bytes32;
    readonly nullifierRoot: Bytes32;
}
/** An unused slot: id and both roots are zero. */
export declare const ZERO_TREE_SLOT: TreeSlot;
/** The field element a `u16` tree id enters a hash as: right-aligned big-endian. */
export declare function treeIdField(treeId: number): Bytes32;
/** `Poseidon(tree_id, utxo_root, nullifier_root)`. Mirrors Rust `TreeSlot::hash`. */
export declare function treeSlotHash(slot: TreeSlot): Bytes32;
/**
 * The single public-input element the slots enter as: a right fold over the
 * slot hashes, so the on-chain verifier can start from a precomputed all-zero
 * suffix. Mirrors Rust `tree_slots_hash_chain`; takes exactly `INPUT_TREES`
 * slots.
 */
export declare function treeSlotsHashChain(slots: readonly TreeSlot[]): Bytes32;
/**
 * The slot layout of a proof: the input trees in the order the inputs
 * reference them, then zero slots. The shielded pool fills the same layout
 * from its run of input tree accounts.
 */
export declare function inputTreeSlots(inputTrees: readonly TreeSlot[]): readonly TreeSlot[];
