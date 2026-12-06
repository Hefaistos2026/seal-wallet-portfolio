import { SPP_SUPPORTED_SHAPES } from "../interface/shape.js";
const U64_MAX = 0xffffffffffffffffn;
/**
 * @internal Notes a wallet spend selects at most, Rust `MAX_SPEND_INPUTS`. Selection
 * pads with random dummies, so the cheapest shape holding this many notes still
 * fits one transaction with two encrypted outputs, inputs from every allowed
 * tree, an owner signer other than the payer and an SPL withdrawal; the next
 * wider shape does not. A wider balance merges first.
 */
export const MAX_SPEND_INPUTS = 40;
/**
 * @internal UTXOs a spend with `outputs` outputs selects at most: the widest
 * shape holding that many outputs, capped at `MAX_SPEND_INPUTS`. A transfer with
 * two payments and change proves on 4-output keys, which take at most 24 UTXOs.
 */
export function maxSpendInputs(outputs) {
    const widest = SPP_SUPPORTED_SHAPES.filter((shape) => shape.outputs >= outputs).reduce((max, shape) => Math.max(max, shape.inputs), 0);
    return Math.min(MAX_SPEND_INPUTS, widest);
}
/** @internal Rust `WalletUtxo::is_plain`, a UTXO the default rail can always prove. */
export function isPlainUtxo(entry) {
    return (entry.utxo.ringProgramId === undefined &&
        entry.ringDataHash === undefined &&
        entry.dataHash === undefined &&
        entry.utxo.data.isEmpty());
}
/** @internal */
export function selectUtxos(input) {
    const policy = input.policy;
    const candidates = input.wallet
        .utxos()
        .filter((entry) => !entry.spent &&
        entry.utxo.asset === input.asset &&
        entry.utxo.amount > 0n &&
        policy.eligible(entry) &&
        (policy.tree.kind !== "fixed" || entry.outputContext.tree === policy.tree.tree));
    if (policy.tree.kind === "infer" && candidates.length === 0) {
        throw policy.errors.insufficient({ asset: input.asset, requested: 1n, available: 0n });
    }
    const sorted = [...candidates].sort((left, right) => {
        const ascending = left.utxo.amount < right.utxo.amount ? -1 : left.utxo.amount > right.utxo.amount ? 1 : 0;
        return policy.ordering === "largestFirst" ? -ascending : ascending;
    });
    let total = 0n;
    for (const entry of sorted) {
        total += entry.utxo.amount;
        if (policy.allowWideBalance !== true && total > U64_MAX)
            throw policy.errors.overflow({ available: total });
    }
    if (input.target.kind === "consolidate") {
        const entries = sorted.slice(0, policy.maxInputs);
        if (entries.length < input.target.minInputs) {
            throw requiredError(policy.errors.tooFewUtxos, "tooFewUtxos")({
                eligible: entries.length,
                minimum: input.target.minInputs,
            });
        }
        return grouped(entries, input.asset, policy, total);
    }
    const amount = input.target.amount;
    const entries = [];
    let available = 0n;
    for (const entry of sorted.slice(0, policy.maxInputs)) {
        entries.push(entry);
        available += entry.utxo.amount;
        if (available >= amount)
            break;
    }
    if (available < amount) {
        if (total >= amount) {
            throw policy.errors.tooManyInputs({ eligible: sorted.length, max: policy.maxInputs });
        }
        throw policy.errors.insufficient({ asset: input.asset, requested: amount, available: total });
    }
    return grouped(entries, input.asset, policy, total);
}
/**
 * The selected entries are reordered into per-tree runs, keeping the amount
 * order inside each. A policy that infers the trees refuses more trees than
 * its `maxTrees`.
 */
function grouped(entries, asset, policy, total) {
    const trees = [];
    for (const entry of entries) {
        if (!trees.includes(entry.outputContext.tree))
            trees.push(entry.outputContext.tree);
    }
    if (policy.tree.kind === "infer" && trees.length > policy.tree.maxTrees) {
        throw requiredError(policy.errors.multipleTrees, "multipleTrees")({
            asset,
            treeCount: trees.length,
        });
    }
    return Object.freeze({
        entries: Object.freeze(trees.flatMap((tree) => entries.filter((entry) => entry.outputContext.tree === tree))),
        trees: Object.freeze(trees),
        total,
    });
}
function requiredError(handler, name) {
    if (handler === undefined) {
        throw new Error(`the selection policy names no ${name} error`);
    }
    return handler;
}
