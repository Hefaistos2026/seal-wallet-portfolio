import { equalBytes } from "../../interface/bytes.js";
import { randomBlinding, randomSalt } from "../../keypair/bytes.js";
import { mergeDummyNullifier, mergeOutputBlinding, mergeOutputKey, mergePrivateTxBlinding, } from "../../keypair/merge/index.js";
import { X25519PublicKey } from "../../keypair/x25519.js";
import { Data } from "../data.js";
import { MAX_MERGE_INPUTS, MERGE_SUPPORTED_INPUT_COUNTS, mergePaddedInputCount, } from "../../interface/constants.js";
import { TransactionError } from "../error.js";
import { checked, decodeAddress } from "../internal.js";
import { DEFAULT_TREE_ID } from "../../interface/tree-slot.js";
import { encodeSplitBundle, encryptSplit } from "../serialization/codecs.js";
import { encryptMergeOutput } from "../serialization/merge.js";
import { ProofInputUtxo, checkedTreeId, createProofOutput, outputBlindingSeed, transactOutputBlinding, } from "../utxo.js";
import {} from "../asset.js";
import { SppProofInputs, createExternalData, singleInputTreeId, } from "./transact.js";
const U64_MAX = 0xffffffffffffffffn;
function checkedU64(value, field) {
    if (typeof value !== "bigint" || value < 0n || value > U64_MAX) {
        throw new TransactionError("TRANSACTION_INVALID_AMOUNT", {
            field,
            value: String(value),
        });
    }
    return value;
}
export class PreparedMerge {
    inputs;
    output;
    expiryUnixTs;
    signingPublicKey;
    nullifierPublicKey;
    /** The tree every input is spent from. */
    inputTreeId;
    /** The tree the merged output is appended to. */
    outputTreeId;
    #dummyNullifiers;
    #privateTxBlinding;
    #outputCiphertextSalt;
    #outputCiphertext;
    constructor(input) {
        if (!MERGE_SUPPORTED_INPUT_COUNTS.includes(input.inputs.length)) {
            throw new TransactionError("TRANSACTION_INVALID_OUTPUT_COUNT", {
                expected: paddedInputCount(input.inputs.length),
                actual: input.inputs.length,
            });
        }
        let sawDummy = false;
        let sawCompact = false;
        let dummies = 0;
        let sent = 0;
        input.inputs.forEach((spend, index) => {
            if (spend.isCompact()) {
                sawCompact = true;
                dummies++;
                return;
            }
            // SPP appends the zeros after the sent nullifiers, so compact padding
            // anywhere else proves a different chain than SPP rebuilds.
            if (sawCompact) {
                throw new TransactionError("TRANSACTION_SLOT_AFTER_COMPACT_PADDING", {
                    side: "input",
                    index,
                });
            }
            sent++;
            if (spend.isDummy()) {
                sawDummy = true;
                dummies++;
            }
            else if (sawDummy) {
                throw new TransactionError("TRANSACTION_DUMMY_INPUT_NOT_ALLOWED", { index });
            }
        });
        // SPP picks the merge circuit from the sent count, so compact padding must
        // fill exactly the narrowest circuit that holds the sent inputs.
        if (sawCompact && mergePaddedInputCount(sent) !== input.inputs.length) {
            throw new TransactionError("TRANSACTION_UNSUPPORTED_SHAPE", {
                inputs: input.inputs.length,
                sent,
            });
        }
        if (input.dummyNullifiers.length !== dummies) {
            throw new TransactionError("TRANSACTION_INVALID_LENGTH", {
                field: "dummyNullifiers",
                expected: dummies,
                actual: input.dummyNullifiers.length,
            });
        }
        this.inputTreeId = singleInputTreeId(input.inputs);
        this.inputs = Object.freeze([...input.inputs]);
        this.output = input.output;
        this.expiryUnixTs = checkedU64(input.expiryUnixTs, "expiryUnixTs");
        this.signingPublicKey = input.signingPublicKey;
        this.nullifierPublicKey = checked(input.nullifierPublicKey, 32, "nullifier public key");
        this.#dummyNullifiers = Object.freeze(input.dummyNullifiers.map((nullifier, index) => checked(nullifier, 32, `dummy nullifier ${String(index)}`)));
        this.#privateTxBlinding = checked(input.privateTxBlinding, 32, "merge private tx blinding");
        this.#outputCiphertextSalt = checked(input.outputCiphertextSalt, 16, "merge output ciphertext salt");
        if (input.outputCiphertext.length !== 3) {
            throw new TransactionError("TRANSACTION_INVALID_LENGTH", {
                field: "outputCiphertext",
                expected: 3,
                actual: input.outputCiphertext.length,
            });
        }
        const [ciphertext0, ciphertext1, ciphertext2] = input.outputCiphertext.map((element) => checked(element, 32, "merge output ciphertext"));
        if (ciphertext0 === undefined || ciphertext1 === undefined || ciphertext2 === undefined) {
            throw new TransactionError("TRANSACTION_INVALID_LENGTH", { field: "outputCiphertext" });
        }
        this.#outputCiphertext = Object.freeze([ciphertext0, ciphertext1, ciphertext2]);
        this.outputTreeId = checkedTreeId(input.outputTreeId);
    }
    /** The merged output's commitment in `outputTreeId`. */
    outputHash() {
        return this.output.hash(this.outputTreeId);
    }
    inputUtxoHashes() {
        return realInputContexts(this.inputs, this.output.ringProgramId === undefined ? hasData : hasUtxoData);
    }
    dummyNullifiers() {
        return Object.freeze(this.#dummyNullifiers.map((value) => new Uint8Array(value)));
    }
    privateTxBlinding() {
        return new Uint8Array(this.#privateTxBlinding);
    }
    outputCiphertextSalt() {
        return new Uint8Array(this.#outputCiphertextSalt);
    }
    outputCiphertext() {
        const [ciphertext0, ciphertext1, ciphertext2] = this.#outputCiphertext;
        return Object.freeze([
            new Uint8Array(ciphertext0),
            new Uint8Array(ciphertext1),
            new Uint8Array(ciphertext2),
        ]);
    }
    /** The slots the padding fills, in order; what `dummyNullifiers` was derived for. */
    static dummySlots(realInputs) {
        return Array.from({ length: paddedInputCount(realInputs) - realInputs }, (_, offset) => realInputs + offset);
    }
}
function paddedInputCount(realInputs) {
    const count = mergePaddedInputCount(realInputs);
    if (count === undefined) {
        throw new TransactionError("TRANSACTION_TOO_MANY_INPUTS", {
            got: realInputs,
            max: MAX_MERGE_INPUTS,
        });
    }
    return count;
}
/** An input carrying program or ring data, which the plain merge rail never consolidates. */
function hasData(input) {
    return (input.dataHash !== undefined || input.ringDataHash !== undefined || !input.utxo.data.isEmpty());
}
function hasUtxoData(input) {
    return (input.dataHash !== undefined ||
        input.utxo.data.records().some((record) => record.kind === "utxoData"));
}
/**
 * Commitments for the real inputs only. The rail's data policy is re-checked here
 * because the prepared value is publicly constructible, so the builder's check is
 * not the only way in.
 */
function realInputContexts(inputs, disqualifying) {
    return inputs
        .filter((input) => !input.isDummy())
        .map((input, index) => {
        if (disqualifying(input)) {
            throw new TransactionError("TRANSACTION_MERGE_INPUT_HAS_DATA", { index });
        }
        return Object.freeze({
            index,
            utxoHash: input.hash(),
            nullifier: input.nullifier(),
        });
    });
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
export class Merge {
    #prepared;
    constructor(input) {
        const inputs = input.inputs;
        if (inputs.length === 0)
            throw new TransactionError("TRANSACTION_NO_INPUTS");
        const width = paddedInputCount(inputs.length);
        const address = input.address;
        const owner = address.signingPublicKey;
        const firstInput = inputs[0];
        if (!firstInput)
            throw new TransactionError("TRANSACTION_NO_INPUTS");
        const asset = firstInput.utxo.asset;
        let amount = 0n;
        inputs.forEach((spend, index) => {
            if (spend.utxo.owner.signatureType() !== owner.signatureType()) {
                throw new TransactionError("TRANSACTION_MERGE_INPUT_RAIL_MISMATCH", { index });
            }
            if (!equalBytes(spend.utxo.owner.toBytes(), owner.toBytes())) {
                throw new TransactionError("TRANSACTION_MERGE_INPUT_OWNER_MISMATCH", { index });
            }
            if (!equalBytes(spend.nullifierPublicKey, address.nullifierPublicKey)) {
                throw new TransactionError("TRANSACTION_MERGE_INPUT_NULLIFIER_KEY_MISMATCH", { index });
            }
            if (spend.utxo.asset !== asset) {
                throw new TransactionError("TRANSACTION_MERGE_INPUT_ASSET_MISMATCH", { index });
            }
            if (spend.utxo.ringProgramId !== input.ring?.programId) {
                throw new TransactionError("TRANSACTION_MERGE_INPUT_RING_MISMATCH", { index });
            }
            if (input.ring === undefined ? hasData(spend) : hasUtxoData(spend)) {
                throw new TransactionError("TRANSACTION_MERGE_INPUT_HAS_DATA", { index });
            }
            amount += spend.utxo.amount;
            if (amount > 0xffffffffffffffffn) {
                throw new TransactionError("TRANSACTION_SELECTED_BALANCE_OVERFLOW");
            }
        });
        const inputTreeId = singleInputTreeId(inputs);
        const padded = [...inputs];
        while (padded.length < width)
            padded.push(ProofInputUtxo.compact(inputTreeId));
        const outputCiphertextSalt = checked(input.outputCiphertextSalt ?? randomSalt(), 16, "merge output ciphertext salt");
        const outputKey = checked(input.outputKey, 32, "merge output key");
        let outputCiphertext;
        try {
            outputCiphertext = encryptMergeOutput({ amount, mint: asset }, outputKey, outputCiphertextSalt);
        }
        finally {
            outputKey.fill(0);
        }
        this.#prepared = new PreparedMerge({
            inputs: padded,
            output: createProofOutput({
                ownerAddress: address,
                asset,
                amount,
                blinding: checked(input.outputBlinding, 32, "merge output blinding"),
                ...(input.ring === undefined
                    ? {}
                    : {
                        ringProgramId: input.ring.programId,
                        ...(input.ring.outputDataHash === undefined
                            ? {}
                            : { ringDataHash: input.ring.outputDataHash }),
                    }),
            }),
            expiryUnixTs: U64_MAX,
            signingPublicKey: owner,
            nullifierPublicKey: address.nullifierPublicKey,
            dummyNullifiers: input.dummyNullifiers,
            privateTxBlinding: input.privateTxBlinding,
            outputCiphertextSalt,
            outputCiphertext,
            outputTreeId: checkedTreeId(input.outputTreeId ?? DEFAULT_TREE_ID),
        });
    }
    /** Keypair rail: derives all nullifier-key values here; the key never leaves this call. */
    static fromKeypair(keypair, inputs, outputTreeId = DEFAULT_TREE_ID) {
        const first = inputs[0];
        if (!first)
            throw new TransactionError("TRANSACTION_NO_INPUTS");
        const firstNullifier = first.nullifier();
        const nullifierKey = keypair.nullifierKey();
        let outputKey;
        try {
            outputKey = mergeOutputKey(nullifierKey, firstNullifier);
            return new Merge({
                address: keypair.shieldedAddress(),
                inputs,
                outputBlinding: mergeOutputBlinding(nullifierKey, firstNullifier),
                privateTxBlinding: mergePrivateTxBlinding(nullifierKey, firstNullifier),
                dummyNullifiers: PreparedMerge.dummySlots(inputs.length).map((slot) => mergeDummyNullifier(nullifierKey, firstNullifier, slot)),
                outputKey,
                outputTreeId,
            });
        }
        finally {
            outputKey?.fill(0);
            nullifierKey.destroy();
        }
    }
    prepare() {
        return this.#prepared;
    }
    withExpiry(expiryUnixTs) {
        this.#prepared = new PreparedMerge({
            inputs: this.#prepared.inputs,
            output: this.#prepared.output,
            expiryUnixTs: checkedU64(expiryUnixTs, "expiryUnixTs"),
            signingPublicKey: this.#prepared.signingPublicKey,
            nullifierPublicKey: this.#prepared.nullifierPublicKey,
            dummyNullifiers: this.#prepared.dummyNullifiers(),
            privateTxBlinding: this.#prepared.privateTxBlinding(),
            outputCiphertextSalt: this.#prepared.outputCiphertextSalt(),
            outputCiphertext: this.#prepared.outputCiphertext(),
            outputTreeId: this.#prepared.outputTreeId,
        });
        return this;
    }
    /** Mirrors Rust `with_output_tree_id`. */
    withOutputTreeId(outputTreeId) {
        this.#prepared = new PreparedMerge({
            inputs: this.#prepared.inputs,
            output: this.#prepared.output,
            expiryUnixTs: this.#prepared.expiryUnixTs,
            signingPublicKey: this.#prepared.signingPublicKey,
            nullifierPublicKey: this.#prepared.nullifierPublicKey,
            dummyNullifiers: this.#prepared.dummyNullifiers(),
            privateTxBlinding: this.#prepared.privateTxBlinding(),
            outputCiphertextSalt: this.#prepared.outputCiphertextSalt(),
            outputCiphertext: this.#prepared.outputCiphertext(),
            outputTreeId: checkedTreeId(outputTreeId),
        });
        return this;
    }
}
export class ConfidentialSplit {
    #owner;
    #input;
    #asset;
    #numOutputs;
    #perOutputAmount;
    #payer;
    #blindingSeed = randomBlinding();
    #outputTreeId = DEFAULT_TREE_ID;
    constructor(input) {
        if (!Number.isInteger(input.numOutputs) || input.numOutputs < 2 || input.numOutputs > 8) {
            throw new TransactionError("TRANSACTION_SPLIT_INVALID_PART_COUNT", {
                numOutputs: input.numOutputs,
            });
        }
        // Ownership is proven from the nullifier secret behind `ownerHash`, so an
        // input the splitter cannot open is unprovable. A zero-owner slot has no
        // openable owner hash at all.
        if (input.input.isDummy()) {
            throw new TransactionError("TRANSACTION_SPLIT_INPUT_IS_DUMMY");
        }
        if (!equalBytes(input.input.utxo.owner.toBytes(), input.owner.signingPublicKey.toBytes())) {
            throw new TransactionError("TRANSACTION_SPLIT_INPUT_OWNER_MISMATCH");
        }
        if (!equalBytes(input.input.nullifierPublicKey, input.owner.nullifierPublicKey)) {
            throw new TransactionError("TRANSACTION_SPLIT_INPUT_NULLIFIER_KEY_MISMATCH");
        }
        if (input.input.utxo.asset !== input.asset) {
            throw new TransactionError("TRANSACTION_SPLIT_INPUT_ASSET_MISMATCH");
        }
        if (input.input.utxo.ringProgramId !== undefined) {
            throw new TransactionError("TRANSACTION_SPLIT_INPUT_RING_MISMATCH");
        }
        if (input.input.dataHash !== undefined ||
            input.input.ringDataHash !== undefined ||
            !input.input.utxo.data.isEmpty()) {
            throw new TransactionError("TRANSACTION_SPLIT_INPUT_HAS_DATA");
        }
        const perOutputAmount = checkedU64(input.perOutputAmount, "perOutputAmount");
        if (perOutputAmount * BigInt(input.numOutputs) !== input.input.utxo.amount) {
            throw new TransactionError("TRANSACTION_SPLIT_AMOUNT_MISMATCH", {
                input: input.input.utxo.amount.toString(),
                numOutputs: input.numOutputs,
                perOutput: perOutputAmount.toString(),
            });
        }
        this.#owner = input.owner;
        this.#input = input.input;
        this.#asset = input.asset;
        this.#numOutputs = input.numOutputs;
        this.#perOutputAmount = perOutputAmount;
        this.#payer = input.payer;
    }
    /** Mirrors Rust `with_output_tree_id`; `DEFAULT_TREE_ID` unless set. */
    withOutputTreeId(outputTreeId) {
        this.#outputTreeId = checkedTreeId(outputTreeId);
        return this;
    }
    prepare() {
        // All eight slots are self-owned real outputs, the unused ones at amount
        // zero; every blinding derives from the first nullifier and the slot index.
        const firstNullifier = this.#input.nullifier();
        const outputSeed = outputBlindingSeed(firstNullifier, this.#blindingSeed);
        const outputs = Array.from({ length: SPLIT_OUTPUT_SLOTS }, (_, index) => createProofOutput({
            ownerAddress: this.#owner,
            asset: this.#asset,
            amount: index < this.#numOutputs ? this.#perOutputAmount : 0n,
            blinding: transactOutputBlinding(firstNullifier, outputSeed, index),
        }));
        return new PreparedSplit({
            owner: this.#owner,
            input: this.#input,
            outputs,
            numOutputs: this.#numOutputs,
            perOutputAmount: this.#perOutputAmount,
            blindingSeed: this.#blindingSeed,
            outputTreeId: this.#outputTreeId,
            payer: this.#payer,
        });
    }
    /**
     * Keypair shortcut: seal the bundle at slot 0 under the owner's own viewing
     * key in one step. The keys rail is `prepare`, `encryptSplit` over the key
     * `ShieldedKeys.transactionKeys` returns, then `PreparedSplit.finalize`.
     */
    sign(keypair, assets) {
        const prepared = this.prepare();
        const viewingKey = keypair.viewingKey();
        const tx = viewingKey.transactionViewingKey(prepared.firstNullifier);
        try {
            const salt = randomSalt();
            return prepared.finalize({
                txViewingPublicKey: tx.publicKey(),
                salt,
                payload: {
                    viewTag: prepared.ownerViewTag(),
                    data: encryptSplit(tx, prepared.owner.viewingPublicKey, encodeSplitBundle(prepared.bundlePlaintext(assets)), salt, 0),
                },
            });
        }
        finally {
            tx.destroy();
            viewingKey.destroy();
        }
    }
}
/** Output slots of the split circuit shape (1 in, 8 out). Mirrors Rust `SPLIT_OUTPUT_SLOTS`. */
export const SPLIT_OUTPUT_SLOTS = 8;
export class PreparedSplit {
    owner;
    input;
    asset;
    outputs;
    firstNullifier;
    numOutputs;
    perOutputAmount;
    /** The private root seed; only the prover request may carry it. */
    blindingSeed;
    /** The tree the input is spent from. */
    inputTreeId;
    /** The tree the eight outputs are appended to. */
    outputTreeId;
    payer;
    constructor(input) {
        if (!Number.isInteger(input.numOutputs) ||
            input.numOutputs < 2 ||
            input.numOutputs > SPLIT_OUTPUT_SLOTS) {
            throw new TransactionError("TRANSACTION_SPLIT_INVALID_PART_COUNT", {
                numOutputs: input.numOutputs,
            });
        }
        if (input.outputs.length !== SPLIT_OUTPUT_SLOTS) {
            throw new TransactionError("TRANSACTION_INVALID_OUTPUT_COUNT", {
                expected: SPLIT_OUTPUT_SLOTS,
                actual: input.outputs.length,
            });
        }
        const perOutputAmount = checkedU64(input.perOutputAmount, "perOutputAmount");
        const blindingSeed = checked(input.blindingSeed, 32, "blinding seed");
        const firstNullifier = input.input.nullifier();
        const outputSeed = outputBlindingSeed(firstNullifier, blindingSeed);
        input.outputs.forEach((output, index) => {
            const expectedAmount = index < input.numOutputs ? perOutputAmount : 0n;
            if (!equalBytes(output.ownerHash(), input.owner.ownerHash()) ||
                output.asset !== input.input.utxo.asset ||
                output.amount !== expectedAmount ||
                !equalBytes(output.blinding, transactOutputBlinding(firstNullifier, outputSeed, index)) ||
                output.ringProgramId !== undefined ||
                output.ringDataHash !== undefined ||
                output.dataHash !== undefined ||
                !output.data.isEmpty()) {
                throw new TransactionError("TRANSACTION_OUTPUT_DATA_MISMATCH", { index });
            }
        });
        this.owner = input.owner;
        this.input = input.input;
        this.asset = input.input.utxo.asset;
        this.outputs = Object.freeze([...input.outputs]);
        this.firstNullifier = firstNullifier;
        this.numOutputs = input.numOutputs;
        this.perOutputAmount = perOutputAmount;
        this.blindingSeed = blindingSeed;
        this.inputTreeId = input.input.treeId;
        this.outputTreeId = checkedTreeId(input.outputTreeId);
        this.payer = input.payer;
    }
    /** The derived seed the bundle discloses; the root `blindingSeed` never leaves the prover path. */
    outputBlindingSeed() {
        return outputBlindingSeed(this.firstNullifier, this.blindingSeed);
    }
    /**
     * The bundle carries the derived output seed, never the root: all eight
     * outputs are self-owned, and a reader recovers every blinding from the seed
     * and the first nullifier.
     */
    bundlePlaintext(assets) {
        return {
            ownerPublicKey: this.owner.signingPublicKey,
            numOutputs: this.numOutputs,
            assetId: assets.assetId(this.input.utxo.asset),
            assetAmount: this.perOutputAmount,
            blindingSeed: this.outputBlindingSeed(),
            data: new Data(),
        };
    }
    /**
     * The owner's confidential view tag. It tags the bundle at slot 0 and every
     * covered real output, and equals the bundle view tag because the split is
     * self-owned.
     */
    ownerViewTag() {
        return this.owner.confidentialViewTag();
    }
    finalize(input) {
        const tag = this.ownerViewTag();
        // A split is self-owned throughout. When the owner is the fee payer the tag
        // is already account index 0 and costs 2 bytes instead of 33; a sponsored
        // split carries the inline tag.
        const ownerTag = equalBytes(tag, decodeAddress(this.payer))
            ? { kind: "account", index: 0 }
            : { kind: "inline", value: tag };
        const outputs = this.outputs.map((output, index) => ({
            utxoHash: output.hash(this.outputTreeId),
            ownerTag,
            ...(index === 0 ? { data: new Uint8Array(input.payload.data) } : {}),
        }));
        return new SppProofInputs({
            payer: this.payer,
            inputUtxos: [this.input],
            outputs: this.outputs,
            externalData: createExternalData({
                txViewingPublicKey: input.txViewingPublicKey,
                salt: input.salt,
                outputs,
                resolvedOwnerTags: this.outputs.map(() => tag),
                messages: [],
            }),
            blindingSeed: this.blindingSeed,
            outputTreeId: this.outputTreeId,
        });
    }
}
