import { getAddressEncoder } from "@solana/kit";
import { withProofDataRetry } from "../client/retry.js";
import { bytesKey, equalBytes } from "../interface/bytes.js";
import { prepareMerge } from "../flows/merge.js";
import { SOL_MINT } from "../transaction/asset.js";
import { initializePoseidon } from "../hasher/index.js";
import { MAX_MERGE_INPUTS, MERGE_INPUT_COUNT } from "../interface/constants.js";
import { MergeEncryptionScheme } from "../interface/state.js";
import { isPlainUtxo, selectUtxos, } from "../flows/select.js";
import { reservedUtxoKeys, unreserved } from "../flows/reserve.js";
import { approveUnattended, checkIntentApproval, ownerSolanaAccount, } from "../transaction/wallet/intent.js";
import { WalletError, wrapWalletError } from "./error.js";
import { reserveWalletEntries } from "./internal.js";
import { proofInputFromEntry } from "./private-transaction.js";
import { internalMergeRecord } from "./registry.js";
const addressEncoder = getAddressEncoder();
const mergeSelectionErrors = {
    insufficient: () => new WalletError("WALLET_NOTHING_TO_MERGE"),
    tooManyInputs: ({ eligible, max }) => new WalletError("WALLET_TOO_MANY_INPUTS", { details: { got: eligible, max } }),
    overflow: ({ available }) => new WalletError("WALLET_SELECTED_BALANCE_OVERFLOW", {
        details: { available: available.toString() },
    }),
    multipleTrees: () => new WalletError("WALLET_MULTIPLE_INPUT_TREES"),
    tooFewUtxos: () => new WalletError("WALLET_NOTHING_TO_MERGE"),
};
function mergePolicy(reserved) {
    return {
        eligible: (entry) => isPlainUtxo(entry) && unreserved(reserved)(entry),
        ordering: "smallestFirst",
        maxInputs: MERGE_INPUT_COUNT,
        // Merge publishes one input tree, so its inputs may not straddle two.
        tree: { kind: "infer", maxTrees: 1 },
        errors: mergeSelectionErrors,
    };
}
/** @internal */
export async function createMerge(params, context) {
    const selected = selectMergeEntries(params);
    const tree = selected[0]?.outputContext.tree;
    if (tree === undefined)
        throw new WalletError("WALLET_NOTHING_TO_MERGE");
    if (selected.some((entry) => entry.outputContext.tree !== tree)) {
        throw new WalletError("WALLET_INPUT_UTXO_TREE_MISMATCH");
    }
    const reservation = reserveWalletEntries(params.wallet, selected);
    try {
        const address = params.keys.address();
        const inputs = selected.map((entry) => proofInputFromEntry(entry, address));
        const prepared = await prepareMerge({
            keys: params.keys,
            inputs,
            invalidAnswers: () => new WalletError("WALLET_KEYS_BATCH_MISMATCH"),
        }, context);
        return Object.freeze({
            prepared,
            numInputs: selected.length,
            mergedAmount: prepared.output.amount,
            tree,
            reservationId: reservation.id,
        });
    }
    catch (cause) {
        params.wallet._releaseReservation(reservation.id);
        throw cause;
    }
}
function selectMergeEntries(params) {
    const hashes = params.inputs;
    if (hashes !== undefined) {
        const entries = params.wallet
            .utxos()
            .filter((entry) => !entry.spent && entry.utxo.asset === params.asset);
        if (hashes.length < 2)
            throw new WalletError("WALLET_NOTHING_TO_MERGE");
        if (hashes.length > MAX_MERGE_INPUTS) {
            throw new WalletError("WALLET_TOO_MANY_INPUTS", {
                details: { got: hashes.length, max: MAX_MERGE_INPUTS },
            });
        }
        const seen = new Set();
        return hashes.map((hash) => {
            const key = bytesKey(hash);
            if (seen.has(key))
                throw new WalletError("WALLET_DUPLICATE_INPUT_UTXO");
            seen.add(key);
            const entry = entries.find((candidate) => equalBytes(candidate.outputContext.hash, hash));
            if (entry === undefined)
                throw new WalletError("WALLET_INPUT_UTXO_UNAVAILABLE");
            return entry;
        });
    }
    return selectUtxos({
        wallet: params.wallet,
        asset: params.asset,
        target: { kind: "consolidate", minInputs: 2 },
        policy: mergePolicy(reservedUtxoKeys(params.wallet)),
    }).entries;
}
export async function buildMergeTransaction(input, context) {
    try {
        await initializePoseidon();
        const address = input.keys.address();
        const owner = ownerSolanaAccount(address, input.feePayer);
        const created = await createMerge({
            wallet: input.wallet,
            keys: input.keys,
            asset: input.asset ?? SOL_MINT,
            ...(input.inputs === undefined ? {} : { inputs: input.inputs }),
        }, context);
        try {
            return await proveAndAssembleMerge(input, owner, address, created, context);
        }
        catch (cause) {
            input.wallet._releaseReservation(created.reservationId);
            throw cause;
        }
    }
    catch (cause) {
        throw wrapWalletError("WALLET_BUILD_MERGE", cause);
    }
}
async function proveAndAssembleMerge(input, owner, address, created, context) {
    const intent = {
        kind: "merge",
        asset: input.asset ?? SOL_MINT,
        numInputs: created.numInputs,
        mergedAmount: created.mergedAmount,
    };
    const approval = await (input.approve ?? approveUnattended)({
        solanaPublicKey: owner,
        intent,
        summary: `merge ${String(created.numInputs)} private inputs`,
    });
    checkIntentApproval(approval, intent, (field) => {
        return new WalletError("WALLET_INTENT_MISMATCH", { details: { field } });
    });
    const record = await internalMergeRecord({ rpc: input.client, owner }, context);
    validateMergeBuild(record, owner, address);
    if (input.client.tree !== created.tree) {
        throw new WalletError("WALLET_MERGE_TREE_MISMATCH", {
            details: { proofTree: input.client.tree, submitTree: created.tree },
        });
    }
    const proved = await withProofDataRetry(input.client.proofDataSource, (attempt) => input.client.proveMerge({ prepared: created.prepared, keys: input.keys }, attempt), context);
    return input.client.assembleAuthorizedMergeTransaction({
        proved,
        feePayer: input.feePayer,
        userRecord: record.recordAddress,
    }, context);
}
function validateMergeBuild(record, owner, address) {
    // The program accepts only the record's scheme, and PoseidonCtrV1 is the only
    // scheme this SDK encrypts merge outputs with.
    if (record.mergeEncryption !== MergeEncryptionScheme.PoseidonCtrV1) {
        throw new WalletError("WALLET_MERGE_ENCRYPTION_SCHEME_UNSUPPORTED", {
            details: { owner, mergeEncryption: record.mergeEncryption },
        });
    }
    const signingPublicKey = address.signingPublicKey;
    if (!equalBytes(signingPublicKey.ed25519(), new Uint8Array(addressEncoder.encode(owner)))) {
        throw new WalletError("WALLET_MERGE_SIGNING_KEY_MISMATCH");
    }
    if (!equalBytes(record.nullifierPublicKey, address.nullifierPublicKey)) {
        throw new WalletError("WALLET_MERGE_NULLIFIER_KEY_MISMATCH");
    }
    if (!equalBytes(record.viewingPublicKey, address.viewingPublicKey.toBytes())) {
        throw new WalletError("WALLET_MERGE_VIEWING_KEY_MISMATCH", { details: { owner } });
    }
}
