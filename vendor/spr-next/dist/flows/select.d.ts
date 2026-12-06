import type { Address } from "../interface/types.js";
import type { Wallet, WalletUtxo } from "../transaction/wallet/state.js";
/**
 * @internal Notes a wallet spend selects at most, Rust `MAX_SPEND_INPUTS`. Selection
 * pads with random dummies, so the cheapest shape holding this many notes still
 * fits one transaction with two encrypted outputs, inputs from every allowed
 * tree, an owner signer other than the payer and an SPL withdrawal; the next
 * wider shape does not. A wider balance merges first.
 */
export declare const MAX_SPEND_INPUTS = 40;
/**
 * @internal UTXOs a spend with `outputs` outputs selects at most: the widest
 * shape holding that many outputs, capped at `MAX_SPEND_INPUTS`. A transfer with
 * two payments and change proves on 4-output keys, which take at most 24 UTXOs.
 */
export declare function maxSpendInputs(outputs: number): number;
/** @internal Rust `WalletUtxo::is_plain`, a UTXO the default rail can always prove. */
export declare function isPlainUtxo(entry: WalletUtxo): boolean;
/** @internal */
export interface SpendSelectionErrors {
    insufficient(input: Readonly<{
        asset: Address;
        requested: bigint;
        available: bigint;
    }>): Error;
    tooManyInputs(input: Readonly<{
        eligible: number;
        max: number;
    }>): Error;
    overflow(input: Readonly<{
        available: bigint;
    }>): Error;
    multipleTrees?(input: Readonly<{
        asset: Address;
        treeCount: number;
    }>): Error;
    tooFewUtxos?(input: Readonly<{
        eligible: number;
        minimum: number;
    }>): Error;
}
/** @internal */
export interface SpendPolicy {
    readonly eligible: (entry: WalletUtxo) => boolean;
    readonly ordering: "largestFirst" | "smallestFirst";
    readonly maxInputs: number;
    /** Ring proofs range-check individual outputs, not the wallet's unspent total. */
    readonly allowWideBalance?: true;
    /**
     * `infer` takes the trees the selected UTXOs happen to sit in, up to
     * `maxTrees` of them. A rail that publishes one input tree passes
     * `maxTrees: 1`.
     */
    readonly tree: Readonly<{
        kind: "fixed";
        tree: Address;
    }> | Readonly<{
        kind: "infer";
        maxTrees: number;
    }>;
    readonly errors: SpendSelectionErrors;
}
/** @internal */
export type SpendTarget = Readonly<{
    kind: "cover";
    amount: bigint;
}> | Readonly<{
    kind: "consolidate";
    minInputs: number;
}>;
/** @internal */
export interface SelectedSpendInputs {
    /** Grouped by tree: each tree owns one contiguous run. */
    readonly entries: readonly WalletUtxo[];
    /** The entries' trees, in the order the entries first sit in them. */
    readonly trees: readonly Address[];
    /** The whole eligible balance. */
    readonly total: bigint;
}
/** @internal */
export declare function selectUtxos(input: Readonly<{
    wallet: Wallet;
    asset: Address;
    target: SpendTarget;
    policy: SpendPolicy;
}>): SelectedSpendInputs;
