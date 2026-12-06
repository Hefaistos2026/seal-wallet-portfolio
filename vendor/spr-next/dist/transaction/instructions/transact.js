var _a;
import { address } from "@solana/kit";
import { concatBytes, equalBytes } from "../../interface/bytes.js";
import { NO_CACHE_WRITES, bindCacheWrite } from "../../interface/cache.js";
import { externalDataHash as interfaceExternalDataHash, } from "../../interface/external-data-hash.js";
import { InstructionTag, SOL_INTERFACE } from "../../interface/program.js";
import { CONFIDENTIAL_EDDSA_SHAPES, RING_AUTHORITY_MAX_WIDTH, SPP_SUPPORTED_SHAPES as INTERFACE_SUPPORTED_SHAPES, isTransactShape, ringAuthorityWidth, selectSppShape, selectConfidentialEddsaShape, } from "../../interface/shape.js";
import { CACHE_CAPACITY } from "../../interface/state.js";
import {} from "../../interface/types.js";
import { randomBlinding, randomSalt, randomBytes } from "../../keypair/bytes.js";
import { X25519PublicKey } from "../../keypair/x25519.js";
import { ShieldedKeypair } from "../../keypair/shielded.js";
import { ViewingKey } from "../../keypair/viewing-key.js";
import { Data } from "../data.js";
import { TransactionError } from "../error.js";
import { ZERO_32, bigIntBytes, checkU64, checked, copy, decodeAddress, hashBytes, nonZeroHashChain, poseidon, } from "../internal.js";
import { EncryptedScheme, encodeOutputData, encryptConfidential } from "../serialization/codecs.js";
import { ProofInputUtxo, Utxo, checkedTreeId, createProofOutput, outputBlindingSeed, privateTxBlinding, transactOutputBlinding, } from "../utxo.js";
import { DEFAULT_TREE_ID, MAX_INPUT_TREES } from "../../interface/tree-slot.js";
import { Mint, SOL_ASSET_ID } from "../asset.js";
import { sha256Bytes } from "../../keypair/hash.js";
export const SPP_SUPPORTED_SHAPES = INTERFACE_SUPPORTED_SHAPES;
/**
 * The maximum number of sender-owned change outputs that lead a transfer: an
 * SPL change, then a SOL change. Recipients follow the change outputs present.
 */
export const SENDER_SLOT_COUNT = 2;
/** The BN254 scalar modulus, as the decimal literal Rust pins. */
export const BN254_MODULUS_DEC = "21888242871839275222246405745257275088548364400416034343698204186575808495617";
const BN254_MODULUS = BigInt(BN254_MODULUS_DEC);
const I64_MIN = -(2n ** 63n);
const I64_MAX = 2n ** 63n - 1n;
/**
 * A signed public amount as the field element a proof's public inputs carry: a
 * negative amount wraps around the BN254 modulus. Rust takes an `i64`, so the
 * range check here stands in for the type.
 */
export function signedToField(value) {
    if (typeof value !== "bigint" || value < I64_MIN || value > I64_MAX) {
        throw new TransactionError("TRANSACTION_INVALID_AMOUNT", {
            name: "signed amount",
            minimum: I64_MIN.toString(),
            maximum: I64_MAX.toString(),
            actual: String(value),
        });
    }
    return bigIntBytes(value < 0n ? BN254_MODULUS + value : value);
}
/** The field element an asset mint contributes to a proof's public inputs. */
export function assetField(asset) {
    return hashBytes(decodeAddress(asset));
}
function checkedCount(value, name) {
    if (!Number.isSafeInteger(value) || value < 0) {
        throw new TransactionError("TRANSACTION_UNSUPPORTED_SHAPE", { [name]: value });
    }
    return value;
}
export function canonicalShape(inputs, outputs) {
    checkedCount(inputs, "inputs");
    checkedCount(outputs, "outputs");
    try {
        return selectSppShape(inputs, outputs);
    }
    catch (error) {
        throw new TransactionError("TRANSACTION_UNSUPPORTED_SHAPE", { inputs, outputs }, error);
    }
}
/**
 * The proving system whose slot counts the padded transaction already matches.
 * Unlike `canonicalShape` this rounds nothing up: the counts are final by the
 * time a proof is assembled.
 */
export function exactShape(inputs, outputs) {
    const exact = [...SPP_SUPPORTED_SHAPES, ...CONFIDENTIAL_EDDSA_SHAPES].find((shape) => shape.inputs === inputs && shape.outputs === outputs);
    if (!exact) {
        throw new TransactionError("TRANSACTION_UNSUPPORTED_SHAPE", { inputs, outputs });
    }
    return Object.freeze({ ...exact });
}
export function resolveShape(inputs, outputs, declared) {
    if (declared === undefined)
        return canonicalShape(inputs, outputs);
    checkedCount(inputs, "inputs");
    checkedCount(outputs, "outputs");
    const candidate = declared;
    if (typeof candidate !== "object" || candidate === null) {
        throw new TransactionError("TRANSACTION_UNSUPPORTED_SHAPE", {
            declared: String(candidate),
        });
    }
    const shape = candidate;
    checkedCount(shape.inputs, "declaredInputs");
    checkedCount(shape.outputs, "declaredOutputs");
    // A declared shape may come from any transact rail's key set, Rust
    // `is_transact_shape`; the rail checks its own list when it proves.
    if (!isTransactShape(shape)) {
        throw new TransactionError("TRANSACTION_UNSUPPORTED_SHAPE", {
            inputs: shape.inputs,
            outputs: shape.outputs,
        });
    }
    if (inputs > shape.inputs) {
        throw new TransactionError("TRANSACTION_TOO_MANY_INPUTS", {
            got: inputs,
            max: shape.inputs,
        });
    }
    if (outputs > shape.outputs) {
        throw new TransactionError("TRANSACTION_TOO_MANY_OUTPUTS_FOR_SHAPE", {
            got: outputs,
            max: shape.outputs,
        });
    }
    return Object.freeze({ inputs: shape.inputs, outputs: shape.outputs });
}
/**
 * The ciphertext ordinal that keys AES-CTR for the slot at `position`, the
 * counterpart of Rust `slot_ordinal`. Every published output of a confidential
 * transfer carries a ciphertext, so the ordinal is the output position. It is a
 * `u32` in the HKDF `info` string, and a wrapped value would reuse a
 * `(key, nonce)` pair across two slots.
 */
export function slotOrdinal(position) {
    if (!Number.isInteger(position) || position < 0 || position > 0xffff_ffff) {
        throw new TransactionError("TRANSACTION_OUTPUT_SLOT_OVERFLOW", { position });
    }
    return position;
}
/** Rust's default expiry: `u64::MAX`, meaning no expiry. */
const NO_EXPIRY = 0xffffffffffffffffn;
function externalDataHash(data) {
    if (data.outputs.length !== data.resolvedOwnerTags.length) {
        throw new TransactionError("TRANSACTION_OUTPUT_TAG_MISMATCH");
    }
    if (data.outputs.length > 0xffff || data.messages.length > 0xffff) {
        throw new TransactionError("TRANSACTION_TOO_MANY_OUTPUTS");
    }
    const checkedInteger = (value, byteLength, signed = false) => {
        const bits = byteLength * 8;
        if ((!signed && (value < 0n || value >= 1n << BigInt(bits))) ||
            (signed && BigInt.asIntN(bits, value) !== value)) {
            throw new TransactionError("TRANSACTION_INVALID_AMOUNT", {
                value: value.toString(),
                byteLength,
                signed,
            });
        }
    };
    const checkedLength = (bytes) => {
        if (bytes.length > 0xffff) {
            throw new TransactionError("TRANSACTION_INVALID_DATA_LENGTH", {
                maximum: 0xffff,
                actual: bytes.length,
            });
        }
    };
    checkedInteger(data.expiryUnixTs, 8);
    if (data.interfaceTransfers.length > 0xff) {
        throw new TransactionError("TRANSACTION_TOO_MANY_INTERFACE_TRANSFERS", {
            got: data.interfaceTransfers.length,
            max: 0xff,
        });
    }
    for (const transfer of data.interfaceTransfers) {
        checkedInteger(transfer.amount, 8);
        if (transfer.amount === 0n) {
            throw new TransactionError("TRANSACTION_ZERO_INTERFACE_TRANSFER_AMOUNT");
        }
    }
    data.outputs.forEach((output, index) => {
        if (data.resolvedOwnerTags[index] === undefined) {
            throw new TransactionError("TRANSACTION_OUTPUT_TAG_MISMATCH");
        }
        if (output.data !== undefined)
            checkedLength(output.data);
    });
    data.messages.forEach((message) => {
        checkedLength(message.data);
    });
    return interfaceExternalDataHash({
        instructionDiscriminator: data.instructionDiscriminator,
        expiryUnixTs: data.expiryUnixTs,
        txViewingPk: data.txViewingPublicKey.toBytes(),
        salt: data.salt,
        interfaceTransfers: data.interfaceTransfers.map(settlementInterfaceTransfer),
        ...(data.dataHash === undefined ? {} : { dataHash: data.dataHash }),
        ...(data.ringDataHash === undefined ? {} : { ringDataHash: data.ringDataHash }),
        outputs: data.outputs,
        messages: data.messages,
        settlementAccounts: data.interfaceTransfers.map(settlementAccounts),
        resolvedOwnerTags: data.resolvedOwnerTags,
    });
}
function settlementInterfaceTransfer(transfer) {
    if (transfer.kind === "sol") {
        return transfer.isDeposit
            ? { kind: "solDeposit", amount: transfer.amount }
            : { kind: "solWithdrawal", amount: transfer.amount };
    }
    return transfer.isDeposit
        ? { kind: "splDeposit", amount: transfer.amount, splInterfaceBump: transfer.splInterfaceBump }
        : {
            kind: "splWithdrawal",
            amount: transfer.amount,
            splInterfaceBump: transfer.splInterfaceBump,
        };
}
function settlementAccounts(transfer) {
    return transfer.kind === "sol"
        ? { asset: SOL_INTERFACE, user: transfer.userSolAccount }
        : { asset: transfer.mint, user: transfer.tokenAccount };
}
export function createExternalData(input) {
    const snapshot = {
        ...input,
        instructionDiscriminator: input.instructionDiscriminator ?? InstructionTag.transact,
        expiryUnixTs: input.expiryUnixTs ?? NO_EXPIRY,
        interfaceTransfers: Object.freeze((input.interfaceTransfers ?? []).map((transfer) => Object.freeze({ ...transfer }))),
        salt: checked(input.salt, 16, "salt"),
        // The hash closes over these arrays, so freezing them is what keeps a
        // holder of the returned value from changing the preimage under it.
        outputs: Object.freeze(input.outputs.map((output) => Object.freeze({
            ...output,
            utxoHash: checked(output.utxoHash, 32, "output hash"),
            ownerTag: output.ownerTag.kind === "inline"
                ? Object.freeze({
                    kind: "inline",
                    value: checked(output.ownerTag.value, 32, "output owner tag"),
                })
                : Object.freeze({ ...output.ownerTag }),
            ...(output.data === undefined ? {} : { data: new Uint8Array(output.data) }),
        }))),
        resolvedOwnerTags: Object.freeze(input.resolvedOwnerTags.map((tag) => checked(tag, 32, "resolved owner tag"))),
        messages: Object.freeze(input.messages.map((message) => Object.freeze({
            viewTag: checked(message.viewTag, 32, "message view tag"),
            data: new Uint8Array(message.data),
        }))),
    };
    return sealExternalData(snapshot);
}
/// The builders re-enter through `createExternalData` so a derived value is
/// copied and frozen exactly like the original; a caller keeping the value it
/// passed cannot reach into either.
function sealExternalData(fields) {
    const set = (changed) => createExternalData({ ...fields, ...changed });
    return Object.freeze({
        ...fields,
        hash: () => externalDataHash(fields),
        withInterfaceTransfer: (transfer) => set({ interfaceTransfers: [...fields.interfaceTransfers, transfer] }),
        withInterfaceTransfers: (transfers) => set({ interfaceTransfers: [...transfers] }),
    });
}
export function createInputUtxo(input) {
    const nullifierPublicKey = checked(input.nullifierPublicKey, 32, "nullifier public key");
    const utxo = new Utxo(input.utxo);
    const treeId = input.treeId ?? DEFAULT_TREE_ID;
    if (input.addressNullifier !== undefined) {
        const reserved = addressInput({ ...input, utxo, nullifierPublicKey, treeId }, input.addressNullifier);
        return Object.freeze({
            ...input,
            utxo,
            nullifierPublicKey,
            treeId,
            addressNullifier: reserved.nullifier(),
            hash: () => reserved.hash(),
            isDummy: () => false,
        });
    }
    return Object.freeze({
        ...input,
        utxo,
        nullifierPublicKey,
        treeId,
        hash() {
            return utxo.hash(nullifierPublicKey, treeId, input.dataHash, input.ringDataHash);
        },
        isDummy() {
            return utxo.owner.isZero();
        },
    });
}
/** Rebuilds an address input from its fields; the `ProofInputUtxo` constructor validates it. */
function addressInput(entry, addressNullifier) {
    return new ProofInputUtxo({
        utxo: new Utxo(entry.utxo),
        nullifierPublicKey: entry.nullifierPublicKey,
        nullifier: addressNullifier,
        treeId: entry.treeId,
        ...(entry.dataHash === undefined ? {} : { dataHash: entry.dataHash }),
        ...(entry.ringDataHash === undefined ? {} : { ringDataHash: entry.ringDataHash }),
        address: true,
    });
}
/**
 * The address an input slot reserves, revalidated; undefined for state
 * spends and padding. A `ProofInputUtxo` answers from its own flag, any other
 * input is rebuilt from its fields, so a structural input cannot publish an
 * address its fields do not derive.
 */
function reservedAddress(entry) {
    if (entry instanceof ProofInputUtxo) {
        if (!entry.isAddress())
            return undefined;
        entry.validateAddress();
        return entry.nullifier();
    }
    if (entry.addressNullifier === undefined)
        return undefined;
    return addressInput(entry, entry.addressNullifier).nullifier();
}
/**
 * One input slot of the private transaction hash: an address slot and
 * padding contribute a zero input hash, and only an address slot contributes
 * to the address chain.
 */
function privateTxInputSlot(entry) {
    const address = reservedAddress(entry);
    return {
        inputHash: address !== undefined || entry.isDummy() ? copy(ZERO_32) : entry.hash(),
        address: address ?? copy(ZERO_32),
    };
}
/**
 * The value a transact proof publishes: `Poseidon(nz(inputs), nz(outputs),
 * nz(address nullifiers), blinding)`, where `nz` is `nonZeroHashChain`. The
 * circuit reads one address nullifier per input slot, so a set of any other
 * length is refused.
 */
export function privateTxHash(input) {
    const addressChain = privateTxAddressChain(input);
    return poseidon([
        nonZeroHashChain(input.inputHashes),
        nonZeroHashChain(input.outputHashes),
        addressChain,
        checked(input.blinding, 32, "private tx blinding"),
    ]);
}
export function privateTxAddressChain(input) {
    if (input.addressNullifiers !== undefined &&
        input.addressNullifiers.length !== input.inputHashes.length) {
        throw new TransactionError("TRANSACTION_ADDRESS_HASH_COUNT_MISMATCH", {
            expected: input.inputHashes.length,
            actual: input.addressNullifiers.length,
        });
    }
    return nonZeroHashChain(input.addressNullifiers ?? []);
}
export function sppPrivateTxHashInput(proofInputs) {
    const slots = proofInputs.inputUtxos.map(privateTxInputSlot);
    return Object.freeze({
        inputHashes: slots.map((slot) => slot.inputHash),
        outputHashes: proofInputs.outputs.map((output) => output.isDummy() ? copy(ZERO_32) : output.hash(proofInputs.outputTreeId)),
        addressNullifiers: slots.map((slot) => slot.address),
        blinding: proofInputs.privateTxBlinding(),
    });
}
export function createEncryptedTransaction(input) {
    const inputs = Object.freeze([...input.inputs]);
    const outputs = Object.freeze([...input.outputs]);
    const blinding = checked(input.privateTxBlinding, 32, "private tx blinding");
    return Object.freeze({
        ...input,
        inputs,
        outputs,
        privateTxBlinding: blinding,
        // An unused slot contributes a zero hash, matching the circuit and
        // `SppProofInputs.messageHash`.
        hash() {
            const slots = inputs.map(privateTxInputSlot);
            return privateTxHash({
                inputHashes: slots.map((slot) => slot.inputHash),
                addressNullifiers: slots.map((slot) => slot.address),
                outputHashes: outputs.map((entry) => entry.isDummy() ? copy(ZERO_32) : entry.hash(input.outputTreeId)),
                blinding,
            });
        },
    });
}
/**
 * The trees one proof spends from, in the order the inputs first name them.
 * Mirrors Rust `input_tree_ids`: a transact permits `MAX_INPUT_TREES` trees,
 * and inputs from different trees may interleave.
 */
export function inputTreeIds(inputs) {
    const trees = [];
    inputs.forEach((input, index) => {
        // Compact padding never reaches SPP, so its tree is not an input tree.
        if (input.isCompact() || trees.includes(input.treeId))
            return;
        if (trees.length === MAX_INPUT_TREES) {
            throw new TransactionError("TRANSACTION_TOO_MANY_INPUT_TREES", {
                index,
                got: trees.length + 1,
                max: MAX_INPUT_TREES,
            });
        }
        trees.push(input.treeId);
    });
    if (trees.length === 0)
        throw new TransactionError("TRANSACTION_NO_INPUTS");
    return Object.freeze(trees);
}
/** The one tree a rail that publishes a single input tree spends from: merge. */
export function singleInputTreeId(inputs) {
    const trees = inputTreeIds(inputs);
    const first = trees[0];
    if (first === undefined)
        throw new TransactionError("TRANSACTION_NO_INPUTS");
    if (trees.length !== 1) {
        throw new TransactionError("TRANSACTION_INPUT_TREE_MISMATCH", {
            treeCount: trees.length,
            expected: first,
        });
    }
    return first;
}
export function cacheWriteSlots(outputs, cache, refuse) {
    const writes = [];
    outputs.forEach((output, index) => {
        const slot = output.cacheSlot;
        if (slot === undefined)
            return;
        if (cache === undefined)
            throw refuse({ reason: "withoutWriteCache", index });
        if (output.isDummy())
            throw refuse({ reason: "paddingOutput", index });
        if (!Number.isInteger(slot))
            throw refuse({ reason: "fractionalSlot", index, slot });
        if (slot < 0 || slot >= CACHE_CAPACITY) {
            throw refuse({ reason: "slotOutOfRange", index, slot });
        }
        if (writes.some((entry) => entry.slot === slot)) {
            throw refuse({ reason: "duplicateSlot", index, slot });
        }
        writes.push(Object.freeze({ output: index, slot }));
    });
    if (cache !== undefined && writes.length === 0)
        throw refuse({ reason: "unusedWriteCache" });
    return Object.freeze([...writes, ...NO_CACHE_WRITES.slice(writes.length)]);
}
export function cacheBoundExternalDataHash(externalData, writeSlots, writeCache) {
    return bindCacheWrite(externalData.hash(), writeCache === undefined ? undefined : { cache: writeCache, writeSlots });
}
export function transactMessageHash(privateTxHash, externalDataHash) {
    return sha256Bytes(concatBytes(checked(privateTxHash, 32, "private tx hash"), checked(externalDataHash, 32, "external data hash")));
}
/** Refuses with `code` the first slot that is not `padding` after one that is. */
function checkPaddingLast(slots, padding, side, code) {
    const first = slots.findIndex(padding);
    if (first < 0)
        return;
    const index = slots.findIndex((slot, position) => position > first && !padding(slot));
    if (index >= 0)
        throw new TransactionError(code, { side, index });
}
const isDummySlot = (slot) => slot.isDummy();
const isCompactSlot = (slot) => slot.isCompact();
function transactionCacheWriteRefusal(refusal) {
    switch (refusal.reason) {
        case "withoutWriteCache":
            return new TransactionError("TRANSACTION_CACHED_OUTPUT_WITHOUT_WRITE_CACHE", {
                index: refusal.index,
            });
        case "paddingOutput":
            return new TransactionError("TRANSACTION_CACHED_DUMMY_OUTPUT", { index: refusal.index });
        case "fractionalSlot":
        case "slotOutOfRange":
            return new TransactionError("TRANSACTION_CACHE_SLOT_OUT_OF_RANGE", {
                index: refusal.index,
                slot: refusal.slot,
            });
        case "duplicateSlot":
            return new TransactionError("TRANSACTION_DUPLICATE_CACHE_WRITE_SLOT", {
                index: refusal.index,
                slot: refusal.slot,
            });
        case "unusedWriteCache":
            return new TransactionError("TRANSACTION_UNUSED_WRITE_CACHE");
    }
}
export class SppProofInputs {
    payer;
    inputUtxos;
    outputs;
    externalData;
    /**
     * The private root of this proof's blinding family. It reaches the prover
     * and nothing else: the derived output seed is what bundles disclose.
     */
    blindingSeed;
    /** The tree the outputs are appended to. */
    outputTreeId;
    cacheAccounts;
    constructor(input) {
        this.payer = input.payer;
        this.inputUtxos = Object.freeze([...input.inputUtxos]);
        inputTreeIds(this.inputUtxos);
        this.outputs = Object.freeze([...input.outputs]);
        this.externalData = input.externalData;
        this.blindingSeed = checked(input.blindingSeed, 32, "blinding seed");
        this.outputTreeId = checkedTreeId(input.outputTreeId);
        const { read, write } = input.cacheAccounts ?? {};
        this.cacheAccounts = Object.freeze({
            ...(read === undefined ? {} : { read }),
            ...(write === undefined ? {} : { write }),
        });
        this.checkShape();
    }
    withReadCache(cache) {
        return this.#withCacheAccounts({ ...this.cacheAccounts, read: cache });
    }
    withWriteCache(cache) {
        return this.#withCacheAccounts({ ...this.cacheAccounts, write: cache });
    }
    #withCacheAccounts(cacheAccounts) {
        return new _a({
            payer: this.payer,
            inputUtxos: this.inputUtxos,
            outputs: this.outputs,
            externalData: this.externalData,
            blindingSeed: this.blindingSeed,
            outputTreeId: this.outputTreeId,
            cacheAccounts,
        });
    }
    checkShape() {
        this.inputUtxos.forEach((input) => {
            if (input.isAddress())
                input.validateAddress();
        });
        const shape = exactShape(this.inputUtxos.length, this.outputs.length);
        checkPaddingLast(this.inputUtxos, isDummySlot, "input", "TRANSACTION_REAL_SLOT_AFTER_DUMMY");
        checkPaddingLast(this.outputs, isDummySlot, "output", "TRANSACTION_REAL_SLOT_AFTER_DUMMY");
        // Compact padding is the trailing suffix SPP fills back in, and input slot
        // 0 seeds the output blindings, so it is never compact.
        if (this.inputUtxos[0]?.isCompact() === true) {
            throw new TransactionError("TRANSACTION_NO_INPUTS");
        }
        checkPaddingLast(this.inputUtxos, isCompactSlot, "input", "TRANSACTION_SLOT_AFTER_COMPACT_PADDING");
        checkPaddingLast(this.outputs, isCompactSlot, "output", "TRANSACTION_SLOT_AFTER_COMPACT_PADDING");
        return shape;
    }
    /** The trees the inputs are spent from, in the order they name them. */
    inputTreeIds() {
        return inputTreeIds(this.inputUtxos);
    }
    /**
     * The published nullifier of input slot 0, which the circuit derives every
     * output blinding and the private transaction blinding from. Slot 0 must be
     * a state spend or reserved address.
     */
    firstNullifier() {
        const first = this.inputUtxos[0];
        if (first === undefined || first.isDummy()) {
            throw new TransactionError("TRANSACTION_NO_INPUTS");
        }
        return first.nullifier();
    }
    /** The seed a reader needs to recover every output blinding; safe to disclose. */
    outputBlindingSeed() {
        return outputBlindingSeed(this.firstNullifier(), this.blindingSeed);
    }
    /** The blinding the private transaction hash folds in; never disclosed. */
    privateTxBlinding() {
        return privateTxBlinding(this.firstNullifier(), this.blindingSeed);
    }
    inputUtxoHashes() {
        return this.inputUtxos
            .filter((input) => input.requiresInclusion())
            .map((input) => input.hash());
    }
    inputContexts() {
        return this.inputUtxos
            .filter((input) => input.requiresInclusion())
            .map((input, index) => Object.freeze({
            index,
            utxoHash: input.hash(),
            nullifier: input.nullifier(),
        }));
    }
    /**
     * The nullifiers that need a non-inclusion proof without a state proof:
     * every reserved address, padding slot and cached input.
     */
    dummyNullifiers() {
        return this.inputUtxos
            .filter((input) => !input.requiresInclusion())
            .map((input) => new Uint8Array(input.nullifier()));
    }
    /** The private transaction hash the proof publishes. */
    privateTxHash() {
        return privateTxHash(sppPrivateTxHashInput(this));
    }
    /**
     * The digest the owners sign: `sha256(privateTxHash || externalDataHash)`,
     * where the external data hash includes the cache write, as the proof
     * publishes it.
     */
    messageHash() {
        const { write } = this.cacheAccounts;
        return transactMessageHash(this.privateTxHash(), cacheBoundExternalDataHash(this.externalData, cacheWriteSlots(this.outputs, write, transactionCacheWriteRefusal), write));
    }
}
_a = SppProofInputs;
export const WithdrawalTarget = Object.freeze({
    sol(input) {
        return Object.freeze({ ...input, kind: "sol" });
    },
    spl(input) {
        return Object.freeze({ ...input, kind: "spl" });
    },
});
const ZERO_ADDRESS = address("11111111111111111111111111111111");
export class ConfidentialTransfer {
    #owner;
    #inputs;
    #payer;
    #recipients = [];
    #blindingSeed = randomBlinding();
    #inputTreeIds;
    #outputTreeId = DEFAULT_TREE_ID;
    #withdrawal;
    #shape;
    #ringProgramId;
    #compactPadding = false;
    #confidentialEddsaShape = false;
    /**
     * Like the constructor, but pads unused slots with compact padding instead of
     * random dummies. Compact padding is left out of the instruction and costs no
     * nullifier account, queue entry or tree leaf, but the transfer then reveals
     * its real input and output counts. Mirrors Rust `new_compact`.
     */
    static compact(owner, inputs, feePayer) {
        const transfer = new ConfidentialTransfer(owner, inputs, feePayer);
        transfer.#compactPadding = true;
        return transfer;
    }
    constructor(owner, inputs, feePayer) {
        if (inputs.length === 0)
            throw new TransactionError("TRANSACTION_NO_INPUTS");
        inputs.forEach((input, index) => {
            if (input.isDummy()) {
                throw new TransactionError("TRANSACTION_DUMMY_INPUT_NOT_ALLOWED", { index });
            }
            if (!equalBytes(input.utxo.owner.toBytes(), owner.signingPublicKey.toBytes()) ||
                !equalBytes(input.nullifierPublicKey, owner.nullifierPublicKey)) {
                throw new TransactionError("TRANSACTION_INPUT_OWNER_MISMATCH", { index });
            }
        });
        this.#inputTreeIds = inputTreeIds(inputs);
        this.#owner = owner;
        this.#inputs = [...inputs];
        this.#payer = feePayer;
    }
    /**
     * The tree the outputs are appended to; `DEFAULT_TREE_ID` unless set.
     * Mirrors Rust `with_output_tree_id`.
     */
    withOutputTreeId(outputTreeId) {
        this.#outputTreeId = checkedTreeId(outputTreeId);
        return this;
    }
    /** Selects the cheapest shape with keys for an in-circuit owner signature. */
    withConfidentialEddsaShape() {
        this.#confidentialEddsaShape = true;
        return this;
    }
    withShape(shape) {
        this.#shape = shape;
        return this;
    }
    /** Binds the change and every `send` to one ring, mirrors Rust `with_ring_program_id`. */
    withRingProgramId(ringProgramId) {
        this.#ringProgramId = ringProgramId;
        return this;
    }
    /** The UTXO joins the ring of the transfer, the default ring without one. */
    send(recipient, asset, amount) {
        this.#push({ address: recipient, asset, amount, ring: "transfer" });
    }
    /** The UTXO leaves the transfer ring for the default ring. Mirrors Rust `send_default_ring`. */
    sendDefaultRing(recipient, asset, amount) {
        this.#push({ address: recipient, asset, amount, ring: "default" });
    }
    sendToRing(recipient, asset, amount, ringProgramId) {
        this.#push({ address: recipient, asset, amount, ring: { programId: ringProgramId } });
    }
    // Rust `send` performs no amount check; `checkU64` stands in for its `u64`
    // parameter and nothing more. A zero-amount recipient is a slot Rust builds.
    #push(recipient) {
        checkU64(recipient.amount, "recipient amount");
        this.#recipients.push(recipient);
    }
    withdraw(asset, amount, target) {
        if (this.#withdrawal)
            throw new TransactionError("TRANSACTION_WITHDRAWAL_ALREADY_SET");
        checkU64(amount, "withdrawal amount");
        if (amount === 0n) {
            throw new TransactionError("TRANSACTION_INVALID_AMOUNT", {
                field: "withdrawal amount",
                value: "0",
            });
        }
        if (target.kind === "spl" && asset === ZERO_ADDRESS) {
            throw new TransactionError("TRANSACTION_WITHDRAWAL_ASSET_MISMATCH");
        }
        if (target.kind === "sol" && asset !== ZERO_ADDRESS) {
            throw new TransactionError("TRANSACTION_WITHDRAWAL_ASSET_MISMATCH");
        }
        this.#withdrawal = { asset, amount, target };
    }
    prepare() {
        const splAssets = new Set([
            ...this.#inputs.map((input) => input.utxo.asset),
            ...this.#recipients.map((recipient) => recipient.asset),
            ...(this.#withdrawal ? [this.#withdrawal.asset] : []),
        ].filter((asset) => asset !== ZERO_ADDRESS));
        if (splAssets.size > 1)
            throw new TransactionError("TRANSACTION_MULTIPLE_PUBLIC_SPL_ASSETS");
        const splAsset = [...splAssets][0];
        const publicSol = this.#withdrawal?.asset === ZERO_ADDRESS ? -this.#withdrawal.amount : 0n;
        const publicSpl = this.#withdrawal && this.#withdrawal.asset !== ZERO_ADDRESS ? -this.#withdrawal.amount : 0n;
        const change = (asset, publicAmount) => {
            const inputs = this.#inputs
                .filter((input) => input.utxo.asset === asset)
                .reduce((sum, input) => sum + input.utxo.amount, 0n);
            const sent = this.#recipients
                .filter((recipient) => recipient.asset === asset)
                .reduce((sum, recipient) => sum + recipient.amount, 0n);
            const result = inputs + publicAmount - sent;
            if (result < 0n) {
                throw new TransactionError("TRANSACTION_INSUFFICIENT_BALANCE", {
                    asset,
                    requested: (-result).toString(),
                    available: inputs.toString(),
                });
            }
            return result;
        };
        const splChange = splAsset ? change(splAsset, publicSpl) : 0n;
        const solChange = change(ZERO_ADDRESS, publicSol);
        const firstInput = this.#inputs[0];
        if (!firstInput)
            throw new TransactionError("TRANSACTION_NO_INPUTS");
        const firstNullifier = firstInput.nullifier();
        const splChangeAsset = splAsset !== undefined && splChange > 0n ? splAsset : undefined;
        // Every dummy slot's published tag must name a participant the circuit
        // already sees. A self-paid transfer that keeps no change and pays no
        // shielded recipient has none, so it emits its SOL change slot as a real
        // zero-amount output owned by the sender rather than as padding: the
        // sender then names itself, exactly like an ordinary change output.
        const namesAParticipant = namedInputOwnerTag(this.#inputs, this.#payer) !== undefined ||
            splChangeAsset !== undefined ||
            this.#recipients.length > 0;
        const hasSolChange = solChange > 0n || !namesAParticipant;
        const ring = this.#ringProgramId === undefined ? {} : { ringProgramId: this.#ringProgramId };
        const layouts = [];
        if (splChangeAsset !== undefined) {
            layouts.push({
                ownerAddress: this.#owner,
                asset: splChangeAsset,
                amount: splChange,
                ...ring,
            });
        }
        if (hasSolChange) {
            layouts.push({ ownerAddress: this.#owner, asset: ZERO_ADDRESS, amount: solChange, ...ring });
        }
        const senderOutputCount = layouts.length;
        layouts.push(...this.#recipients.map((recipient) => ({
            ownerAddress: recipient.address,
            asset: recipient.asset,
            amount: recipient.amount,
            ...(recipient.ring === "transfer"
                ? ring
                : recipient.ring === "default"
                    ? {}
                    : { ringProgramId: recipient.ring.programId }),
        })));
        // The circuit recomputes every output blinding from the first nullifier,
        // the derived seed, and the slot's final physical index.
        const outputSeed = outputBlindingSeed(firstNullifier, this.#blindingSeed);
        const outputs = layouts.map((layout, index) => createProofOutput({
            ...layout,
            blinding: transactOutputBlinding(firstNullifier, outputSeed, index),
        }));
        const shape = resolveShape(this.#inputs.length, outputs.length, this.#shape ??
            (this.#confidentialEddsaShape
                ? selectConfidentialEddsaShape(this.#inputs.length, outputs.length)
                : undefined));
        // Padding belongs to `finalize`, where Rust does it: the slots handed to an
        // authority for encryption are the real outputs only.
        const inputs = [...this.#inputs];
        const target = this.#withdrawal?.target;
        const interfaceTransfers = this.#withdrawal === undefined || target === undefined
            ? []
            : target.kind === "sol"
                ? [
                    {
                        kind: "sol",
                        isDeposit: false,
                        amount: this.#withdrawal.amount,
                        userSolAccount: target.recipient,
                    },
                ]
                : [
                    {
                        kind: "spl",
                        mint: this.#withdrawal.asset,
                        isDeposit: false,
                        amount: this.#withdrawal.amount,
                        tokenAccount: target.recipientTokenAccount,
                        splInterfaceBump: target.splInterfaceBump,
                    },
                ];
        return preparedTransfer({
            owner: this.#owner,
            ownerMode: "signed",
            inputs: Object.freeze(inputs),
            outputs: Object.freeze(outputs),
            firstNullifier,
            blindingSeed: copy(this.#blindingSeed),
            inputTreeIds: this.#inputTreeIds,
            outputTreeId: this.#outputTreeId,
            shape,
            payer: this.#payer,
            interfaceTransfers: Object.freeze(interfaceTransfers),
            senderOutputCount,
            ...ring,
            ...(this.#compactPadding ? { compactPadding: true } : {}),
        });
    }
    /**
     * Keypair shortcut: seal every real slot under the owner's own viewing key in
     * one step. The keys rail is `prepare`, `encryptConfidentialTransfer` over the
     * key `ShieldedKeys.transactionKeys` returns, then `PreparedTransfer.finalize`.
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
                payload: encodeConfidentialSlots(prepared.outputs, assets, tx, salt),
            });
        }
        finally {
            tx.destroy();
            viewingKey.destroy();
        }
    }
}
export function prepareRingAuthorityTransfer(input) {
    if (input.inputs.length < 1 ||
        input.inputs.length > RING_AUTHORITY_MAX_WIDTH ||
        input.outputs.length < 1 ||
        input.outputs.length > RING_AUTHORITY_MAX_WIDTH)
        throw new TransactionError("TRANSACTION_UNSUPPORTED_SHAPE", {
            inputs: input.inputs.length,
            outputs: input.outputs.length,
        });
    const totals = new Map();
    for (const [index, spend] of input.inputs.entries()) {
        if (spend.isDummy() || spend.utxo.ringProgramId !== input.ringProgramId) {
            throw new TransactionError("TRANSACTION_INPUT_OUTSIDE_RING", {
                index,
                ringProgramId: input.ringProgramId,
            });
        }
        if (!equalBytes(spend.utxo.owner.ownerProofInputHash(), input.owner.signingPublicKey.ownerProofInputHash()))
            throw new TransactionError("TRANSACTION_INPUT_OWNER_MISMATCH", { index });
        totals.set(spend.utxo.asset, (totals.get(spend.utxo.asset) ?? 0n) + spend.utxo.amount);
    }
    for (const output of input.outputs) {
        checkU64(output.amount, "authority amount");
        if (output.amount === 0n)
            throw new TransactionError("TRANSACTION_INVALID_AMOUNT", { name: "authority amount" });
        totals.set(output.asset, (totals.get(output.asset) ?? 0n) - output.amount);
    }
    const layouts = [];
    for (const [asset, amount] of totals) {
        if (amount < 0n)
            throw new TransactionError("TRANSACTION_INSUFFICIENT_BALANCE", { asset });
        checkU64(amount, "authority change");
        if (amount > 0n)
            layouts.push({
                ownerAddress: input.owner,
                asset,
                amount,
                ringProgramId: input.ringProgramId,
            });
    }
    const senderOutputCount = layouts.length;
    layouts.push(...input.outputs.map((output) => ({
        ownerAddress: output.recipient,
        asset: output.asset,
        amount: output.amount,
        ringProgramId: input.ringProgramId,
    })));
    const width = ringAuthorityWidth(Math.max(input.inputs.length, layouts.length));
    if (width === undefined)
        throw new TransactionError("TRANSACTION_UNSUPPORTED_SHAPE", {
            inputs: input.inputs.length,
            outputs: layouts.length,
        });
    const first = input.inputs[0];
    if (first === undefined || input.inputs.some((spend) => spend.treeId !== first.treeId))
        throw new TransactionError("TRANSACTION_NO_INPUTS");
    const firstNullifier = first.nullifier();
    const seed = randomBlinding();
    const outputSeed = outputBlindingSeed(firstNullifier, seed);
    const outputs = layouts.map((layout, index) => createProofOutput({
        ...layout,
        blinding: transactOutputBlinding(firstNullifier, outputSeed, index),
    }));
    return preparedTransfer({
        owner: input.owner,
        ownerMode: "opaque",
        inputs: Object.freeze([...input.inputs]),
        outputs: Object.freeze(outputs),
        firstNullifier,
        blindingSeed: seed,
        inputTreeIds: [first.treeId],
        outputTreeId: checkedTreeId(input.outputTreeId),
        shape: { inputs: width, outputs: width },
        payer: input.payer,
        interfaceTransfers: [],
        senderOutputCount,
    });
}
function preparedTransfer(fields) {
    return Object.freeze({
        ...fields,
        outputBlindingSeed: () => outputBlindingSeed(fields.firstNullifier, fields.blindingSeed),
        proofOutputs: () => Object.freeze(finalOutputPlan(fields).outputs),
        finalize: (encrypted) => finalizeTransfer(fields, encrypted),
        withAppendedSlot: (extension) => appendRecordSlot(fields, extension),
    });
}
/** Mirrors Rust `RecordSlots::append`. */
function appendRecordSlot(fields, extension) {
    const { shape, recordSlot } = extension;
    const supported = SPP_SUPPORTED_SHAPES.some((candidate) => candidate.inputs === shape.inputs && candidate.outputs === shape.outputs);
    const realInputs = fields.inputs.filter((input) => !input.isDummy()).length;
    if (!supported ||
        realInputs + 1 > shape.inputs ||
        recordSlot < fields.outputs.length ||
        recordSlot >= shape.outputs) {
        throw new TransactionError("TRANSACTION_UNSUPPORTED_SHAPE", { ...shape, recordSlot });
    }
    const outputSeed = outputBlindingSeed(fields.firstNullifier, fields.blindingSeed);
    const inputs = [...fields.inputs.filter((input) => !input.isDummy()), extension.input];
    while (inputs.length < shape.inputs) {
        inputs.push(ProofInputUtxo.dummy(undefined, extension.input.treeId));
    }
    const sender = fields.owner.signingPublicKey.toBytes();
    const senderOutput = fields.outputs.findIndex((output) => output.ownerAddress !== undefined &&
        equalBytes(output.ownerAddress.signingPublicKey.toBytes(), sender));
    const templateIndex = senderOutput >= 0
        ? senderOutput
        : fields.outputs.findLastIndex((output) => output.ownerAddress !== undefined);
    const template = fields.outputs[templateIndex];
    const outputs = [...fields.outputs];
    while (outputs.length < recordSlot) {
        outputs.push(createProofOutput({
            ownerAddress: template?.ownerAddress ?? fields.owner,
            asset: template?.asset ?? ZERO_ADDRESS,
            amount: 0n,
            blinding: transactOutputBlinding(fields.firstNullifier, outputSeed, outputs.length),
        }));
    }
    const expected = transactOutputBlinding(fields.firstNullifier, outputSeed, outputs.length);
    if (!equalBytes(extension.output.blinding, expected)) {
        throw new TransactionError("TRANSACTION_OUTPUT_BLINDING_MISMATCH", {
            reason: "recordBlinding",
        });
    }
    const recordPadding = {
        start: fields.outputs.length,
        end: outputs.length,
        ...(template === undefined ? {} : { template: templateIndex }),
    };
    outputs.push(extension.output);
    // Compact padding trails the record, so the record stays the last output SPP carries.
    while (outputs.length < shape.outputs) {
        outputs.push(createProofOutput({
            asset: ZERO_ADDRESS,
            amount: 0n,
            blinding: transactOutputBlinding(fields.firstNullifier, outputSeed, outputs.length),
            compact: true,
        }));
    }
    return preparedTransfer({
        ...fields,
        inputs,
        outputs,
        inputTreeIds: inputTreeIds(inputs),
        shape,
        recordPadding,
    });
}
/**
 * View tag of the first real input owner that is not the fee payer, if any.
 * A fee sponsor signs without taking part in the shielded transfer, so the
 * circuit refuses to let a padding slot name it. Mirrors Rust
 * `named_input_owner_tag`.
 */
function namedInputOwnerTag(inputs, payer) {
    const payerBytes = decodeAddress(payer);
    for (const spend of inputs) {
        if (spend.isDummy())
            continue;
        const tag = spend.utxo.owner.confidentialViewTag();
        if (!equalBytes(tag, payerBytes))
            return tag;
    }
    return undefined;
}
/**
 * The published owner tag of every padding slot. A pad must be
 * indistinguishable from a real slot, so the circuit lets it name any
 * participant it already sees, an owner signer other than the fee payer or a
 * real output's owner, and nothing else, so a pad can never attribute the
 * transaction to a third party. Self-attribution is always available, which is
 * why `ConfidentialTransfer.prepare` keeps a real zero-amount change output for
 * a self-paid transfer that would otherwise name nobody. Mirrors Rust
 * `dummy_owner_tag`.
 */
function dummyOwnerTag(inputs, outputs, payer) {
    const named = namedInputOwnerTag(inputs, payer);
    if (named !== undefined)
        return named;
    for (const output of outputs) {
        if (output.ownerAddress !== undefined) {
            return output.ownerAddress.signingPublicKey.confidentialViewTag();
        }
    }
    throw new TransactionError("TRANSACTION_NO_DUMMY_OWNER_TAG_PARTICIPANT");
}
function finalizeTransfer(prepared, encrypted) {
    // Slots are read by output position, so a longer list would be dropped
    // without a trace rather than encrypted into the transaction.
    if (encrypted.payload.length > prepared.shape.outputs) {
        throw new TransactionError("TRANSACTION_EXCESS_OUTPUT_SLOTS", {
            got: encrypted.payload.length,
            outputs: prepared.shape.outputs,
        });
    }
    // An owner who is also the fee payer is already account index 0, so the tag
    // costs 2 bytes instead of the 33 an inline owner needs.
    const senderResolved = prepared.owner.confidentialViewTag();
    const senderTag = equalBytes(senderResolved, decodeAddress(prepared.payer))
        ? { kind: "account", index: 0 }
        : { kind: "inline", value: senderResolved };
    const { outputs: outputUtxos, padCount, padTag } = finalOutputPlan(prepared);
    // Random dummies join the last input tree, as the prover hashes them. Compact
    // padding takes the first: SPP reads its omitted tree index as 0.
    const paddingTreeId = prepared.compactPadding
        ? prepared.inputTreeIds[0]
        : prepared.inputTreeIds.at(-1);
    if (paddingTreeId === undefined)
        throw new TransactionError("TRANSACTION_NO_INPUTS");
    const inputUtxos = [...prepared.inputs];
    while (inputUtxos.length < prepared.shape.inputs) {
        inputUtxos.push(prepared.compactPadding
            ? ProofInputUtxo.compact(paddingTreeId)
            : ProofInputUtxo.dummy(undefined, paddingTreeId));
    }
    // Length-matched random ciphertext for every position without a real encoding:
    // padded slots and slots the payload leaves empty.
    const needsDummyCiphertext = (padCount > 0 && prepared.compactPadding !== true) ||
        prepared.outputs.some((_, index) => encrypted.payload[index] === undefined);
    const dummyLength = needsDummyCiphertext ? dummyCiphertextLength(encrypted.salt) : 0;
    // 1:1 output assembly. Every published slot carries its own ciphertext.
    // Change positions keep the compact sender tag; recipient positions take
    // the inline tag of their ciphertext; padded positions carry a
    // length-matched random ciphertext under the pad tag.
    const outputs = [];
    const resolved = [];
    const padding = prepared.recordPadding;
    for (let index = 0; index < outputUtxos.length; index++) {
        const output = outputUtxos[index];
        if (!output)
            throw new TransactionError("TRANSACTION_MISSING_OUTPUT", { index });
        // Compact padding is the trailing suffix SPP fills back in.
        if (output.isCompact())
            continue;
        const slot = encrypted.payload[index];
        const utxoHash = output.hash(prepared.outputTreeId);
        if (output.isDummy()) {
            outputs.push({
                utxoHash,
                // Match a real output to the sender, including its account encoding.
                ownerTag: equalBytes(padTag, senderResolved)
                    ? senderTag
                    : { kind: "inline", value: padTag },
                data: randomBytes(dummyLength),
            });
            resolved.push(padTag);
        }
        else if (padding !== undefined && index >= padding.start && index < padding.end) {
            const ownerTag = padding.template === undefined ? senderTag : outputs[padding.template]?.ownerTag;
            const tag = padding.template === undefined ? senderResolved : resolved[padding.template];
            if (ownerTag === undefined || tag === undefined) {
                throw new TransactionError("TRANSACTION_MISSING_OUTPUT", { index });
            }
            outputs.push({ utxoHash, ownerTag, data: slot?.data ?? randomBytes(dummyLength) });
            resolved.push(tag);
        }
        else if (index < prepared.senderOutputCount) {
            outputs.push({
                utxoHash,
                ownerTag: senderTag,
                data: slot?.data ?? randomBytes(dummyLength),
            });
            resolved.push(senderResolved);
        }
        else {
            const tag = slot?.viewTag ?? output.ownerTag;
            if (!tag)
                throw new TransactionError("TRANSACTION_MISSING_OUTPUT");
            outputs.push({
                utxoHash,
                ownerTag: { kind: "inline", value: tag },
                data: slot?.data ?? randomBytes(dummyLength),
            });
            resolved.push(tag);
        }
    }
    const externalData = createExternalData({
        instructionDiscriminator: encrypted.instructionDiscriminator ?? InstructionTag.transact,
        expiryUnixTs: 0xffffffffffffffffn,
        interfaceTransfers: prepared.interfaceTransfers,
        txViewingPublicKey: encrypted.txViewingPublicKey,
        salt: encrypted.salt,
        outputs,
        resolvedOwnerTags: resolved,
        messages: encrypted.messages ?? [],
    });
    return new SppProofInputs({
        payer: prepared.payer,
        inputUtxos,
        outputs: outputUtxos,
        externalData,
        blindingSeed: prepared.blindingSeed,
        outputTreeId: prepared.outputTreeId,
    });
}
/** Builds the commitment-bearing output prefix once for sealing and finalization. */
function finalOutputPlan(prepared) {
    const padTag = dummyOwnerTag(prepared.ownerMode === "opaque" ? [] : prepared.inputs, prepared.outputs, prepared.payer);
    const outputSeed = outputBlindingSeed(prepared.firstNullifier, prepared.blindingSeed);
    const padCount = Math.max(prepared.shape.outputs - prepared.outputs.length, 0);
    // Dummy owner hashes stay zero after public retagging.
    const outputs = [
        ...prepared.outputs.map((output) => output.isDummy() ? retagDummyOutput(output, padTag) : output),
        ...Array.from({ length: padCount }, (_, offset) => createProofOutput({
            asset: ZERO_ADDRESS,
            amount: 0n,
            blinding: transactOutputBlinding(prepared.firstNullifier, outputSeed, prepared.outputs.length + offset),
            ...(prepared.ringProgramId === undefined ? {} : { ringProgramId: prepared.ringProgramId }),
            ...(prepared.compactPadding ? { compact: true } : { ownerTag: padTag }),
        })),
    ];
    return { outputs, padCount, padTag };
}
/** The same dummy slot under `ownerTag`; a dummy has no owner address, so only the tag changes. */
function retagDummyOutput(output, ownerTag) {
    return createProofOutput({ ...outputInit(output), ownerTag });
}
function outputInit(output) {
    return {
        ...(output.ownerAddress === undefined ? {} : { ownerAddress: output.ownerAddress }),
        asset: output.asset,
        ...(output.mint === undefined ? {} : { mint: output.mint }),
        amount: output.amount,
        blinding: output.blinding,
        data: output.data,
        ...(output.dataHash === undefined ? {} : { dataHash: output.dataHash }),
        ...(output.ringDataHash === undefined ? {} : { ringDataHash: output.ringDataHash }),
        ...(output.ringProgramId === undefined ? {} : { ringProgramId: output.ringProgramId }),
        ...(output.ownerTag === undefined ? {} : { ownerTag: output.ownerTag }),
        ...(output.compact === true ? { compact: true } : {}),
    };
}
/**
 * Encode each real output as its own confidential ciphertext, keyed to that
 * output's owner viewing key, at `slotIndex == output position`. Dummy outputs
 * yield `undefined`; the transfer builder fills those positions with a
 * length-matched random ciphertext under the sender's tag.
 */
export function encodeConfidentialSlots(outputs, assets, tx, salt) {
    return outputs.map((output, slotIndex) => {
        const address = output.ownerAddress;
        if (output.isDummy() || address === undefined)
            return undefined;
        const mint = output.mint === undefined
            ? assets === undefined
                ? undefined
                : Mint.fromRegistry(assets, output.asset)
            : Mint.checked(output.mint, output.asset);
        if (mint === undefined) {
            throw new TransactionError("TRANSACTION_UNKNOWN_MINT", { mint: output.asset });
        }
        if (output.mint !== undefined &&
            assets !== undefined &&
            assets.assetId(mint.asset) !== mint.assetId) {
            throw new TransactionError("TRANSACTION_MINT_MISMATCH", {
                mint: mint.asset,
                assetId: String(mint.assetId),
            });
        }
        return {
            viewTag: address.signingPublicKey.confidentialViewTag(),
            data: encodeOutputData(output.ringProgramId === undefined
                ? EncryptedScheme.confidential
                : EncryptedScheme.ringConfidential, encryptConfidential(tx, address.viewingPublicKey, {
                assetId: mint.assetId,
                amount: output.amount,
                blinding: output.blinding,
                ...(output.ringProgramId === undefined ? {} : { ringProgramId: output.ringProgramId }),
                data: output.data,
            }, salt, slotOrdinal(slotIndex)), "encrypted"),
        };
    });
}
/**
 * The exact ciphertext byte length of a real confidential slot, derived by
 * encoding a throwaway output through the same path. This keeps dummy slots
 * byte-length-indistinguishable from real ones without pinning a brittle constant.
 */
export function dummyCiphertextLength(salt) {
    const throwaway = ViewingKey.generate();
    try {
        return encodeOutputData(EncryptedScheme.confidential, encryptConfidential(throwaway, throwaway.publicKey(), { assetId: SOL_ASSET_ID, amount: 0n, blinding: randomBlinding(), data: new Data() }, salt, 0), "encrypted").length;
    }
    finally {
        throwaway.destroy();
    }
}
