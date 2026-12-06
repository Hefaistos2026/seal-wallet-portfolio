import type { Address, Bytes16, Bytes32 } from "../../interface/types.js";
import type { ShieldedPublicKey } from "../../keypair/public-key.js";
import { X25519PublicKey } from "../../keypair/x25519.js";
import type { ShieldedAddress, ShieldedKeypair } from "../../keypair/shielded.js";
import { type MergeOutputCiphertext } from "../serialization/merge.js";
import { ProofInputUtxo, type ProofOutputUtxo, type TreeId } from "../utxo.js";
import { type AssetRegistry } from "../asset.js";
import { SppProofInputs, type InputUtxoContext } from "./transact.js";
export declare class PreparedMerge {
    #private;
    readonly inputs: readonly ProofInputUtxo[];
    readonly output: ProofOutputUtxo;
    readonly expiryUnixTs: bigint;
    readonly signingPublicKey: ShieldedPublicKey;
    readonly nullifierPublicKey: Bytes32;
    /** The tree every input is spent from. */
    readonly inputTreeId: TreeId;
    /** The tree the merged output is appended to. */
    readonly outputTreeId: TreeId;
    constructor(input: Readonly<{
        inputs: readonly ProofInputUtxo[];
        output: ProofOutputUtxo;
        expiryUnixTs: bigint;
        signingPublicKey: ShieldedPublicKey;
        nullifierPublicKey: Bytes32;
        /**
         * One per padded slot, compact padding included, in slot order:
         * `mergeDummyNullifier(firstNullifier, slot)`. Compact padding publishes
         * 0 in its place but proves non-inclusion of it.
         */
        dummyNullifiers: readonly Bytes32[];
        /** `mergePrivateTxBlinding(firstNullifier)`. */
        privateTxBlinding: Bytes32;
        /** Fresh per proof; the pad nonce of `outputCiphertext`. */
        outputCiphertextSalt: Bytes16;
        /**
         * `encryptMergeOutput` of the output's amount and mint under
         * `mergeOutputKey(firstNullifier)`. The proof binds it, so the owner
         * rebuilds the output from the merge transaction alone.
         */
        outputCiphertext: MergeOutputCiphertext;
        outputTreeId: TreeId;
    }>);
    /** The merged output's commitment in `outputTreeId`. */
    outputHash(): Bytes32;
    inputUtxoHashes(): readonly InputUtxoContext[];
    dummyNullifiers(): readonly Bytes32[];
    privateTxBlinding(): Bytes32;
    outputCiphertextSalt(): Bytes16;
    outputCiphertext(): MergeOutputCiphertext;
    /** The slots the padding fills, in order; what `dummyNullifiers` was derived for. */
    static dummySlots(realInputs: number): readonly number[];
}
/**
 * Consolidates up to `MAX_MERGE_INPUTS` plain UTXOs of one owner and asset into one.
 * The output blinding, private-transaction blinding, and padded slots'
 * nullifiers derive from the nullifier secret; the builder receives them
 * derived by `ShieldedKeys.derive`. The circuit's unused slots are compact
 * padding: each publishes 0 in place of its derived dummy nullifier, which it
 * still proves absent, and the instruction leaves it out, so the merge reveals
 * its real input count. Mirrors Rust `MergeTransaction::new`.
 */
export declare class Merge {
    #private;
    constructor(input: Readonly<{
        address: ShieldedAddress;
        inputs: readonly ProofInputUtxo[];
        /** `mergeOutputBlinding(firstNullifier)`. */
        outputBlinding: Bytes32;
        /** `mergePrivateTxBlinding(firstNullifier)`. */
        privateTxBlinding: Bytes32;
        /** `mergeDummyNullifier(firstNullifier, slot)` for each padded slot. */
        dummyNullifiers: readonly Bytes32[];
        /** `mergeOutputKey(firstNullifier)`, the key of the output ciphertext. */
        outputKey: Bytes32;
        /** The pad nonce of the output ciphertext; a fresh random salt by default. */
        outputCiphertextSalt?: Bytes16;
        outputTreeId?: TreeId;
        ring?: Readonly<{
            programId: Address;
            outputDataHash?: Bytes32;
        }>;
    }>);
    /** Keypair rail: derives all nullifier-key values here; the key never leaves this call. */
    static fromKeypair(keypair: ShieldedKeypair, inputs: readonly ProofInputUtxo[], outputTreeId?: TreeId): Merge;
    prepare(): PreparedMerge;
    withExpiry(expiryUnixTs: bigint): this;
    /** Mirrors Rust `with_output_tree_id`. */
    withOutputTreeId(outputTreeId: TreeId): this;
}
export declare class ConfidentialSplit {
    #private;
    constructor(input: Readonly<{
        owner: ShieldedAddress;
        input: ProofInputUtxo;
        asset: Address;
        numOutputs: number;
        perOutputAmount: bigint;
        payer: Address;
    }>);
    /** Mirrors Rust `with_output_tree_id`; `DEFAULT_TREE_ID` unless set. */
    withOutputTreeId(outputTreeId: TreeId): this;
    prepare(): PreparedSplit;
    /**
     * Keypair shortcut: seal the bundle at slot 0 under the owner's own viewing
     * key in one step. The keys rail is `prepare`, `encryptSplit` over the key
     * `ShieldedKeys.transactionKeys` returns, then `PreparedSplit.finalize`.
     */
    sign(keypair: ShieldedKeypair, assets: AssetRegistry): SppProofInputs;
}
/** Output slots of the split circuit shape (1 in, 8 out). Mirrors Rust `SPLIT_OUTPUT_SLOTS`. */
export declare const SPLIT_OUTPUT_SLOTS = 8;
export declare class PreparedSplit {
    readonly owner: ShieldedAddress;
    readonly input: ProofInputUtxo;
    readonly asset: Address;
    readonly outputs: readonly ProofOutputUtxo[];
    readonly firstNullifier: Bytes32;
    readonly numOutputs: number;
    readonly perOutputAmount: bigint;
    /** The private root seed; only the prover request may carry it. */
    readonly blindingSeed: Bytes32;
    /** The tree the input is spent from. */
    readonly inputTreeId: TreeId;
    /** The tree the eight outputs are appended to. */
    readonly outputTreeId: TreeId;
    readonly payer: Address;
    constructor(input: Readonly<{
        owner: ShieldedAddress;
        input: ProofInputUtxo;
        outputs: readonly ProofOutputUtxo[];
        numOutputs: number;
        perOutputAmount: bigint;
        blindingSeed: Bytes32;
        outputTreeId: TreeId;
        payer: Address;
    }>);
    /** The derived seed the bundle discloses; the root `blindingSeed` never leaves the prover path. */
    outputBlindingSeed(): Bytes32;
    /**
     * The bundle carries the derived output seed, never the root: all eight
     * outputs are self-owned, and a reader recovers every blinding from the seed
     * and the first nullifier.
     */
    bundlePlaintext(assets: AssetRegistry): import("../serialization/codecs.js").SplitBundlePlaintext;
    /**
     * The owner's confidential view tag. It tags the bundle at slot 0 and every
     * covered real output, and equals the bundle view tag because the split is
     * self-owned.
     */
    ownerViewTag(): Bytes32;
    finalize(input: Readonly<{
        txViewingPublicKey: X25519PublicKey;
        salt: Bytes16;
        payload: Readonly<{
            viewTag: Bytes32;
            data: Uint8Array;
        }>;
    }>): SppProofInputs;
}
