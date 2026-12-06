import { getAddressEncoder, isAddress } from "@solana/kit";
import { sha256 } from "@noble/hashes/sha2.js";
import { equalBytes } from "../../interface/bytes.js";
import { RING_AUTHORITY_MAX_WIDTH, SPP_SUPPORTED_SHAPES } from "../../interface/shape.js";
import { ShieldedAddress } from "../../keypair/shielded.js";
import { SOL_MINT } from "../asset.js";
import { TransactionError } from "../error.js";
/**
 * The Ed25519 owner signs directly, while a PDA owner uses the fee payer.
 * @internal
 */
export function ownerSolanaAccount(address, feePayer) {
    return address.signingPublicKey.signatureType() === "ed25519"
        ? address.solanaAddress()
        : feePayer;
}
export const approveUnattended = (request) => Promise.resolve(approveIntent(request.intent));
const INTENT_DOMAIN = "zolana/intent/v1";
const KIND_TAGS = {
    transfer: 1,
    withdrawal: 2,
    split: 3,
    merge: 4,
    ringTransfer: 5,
    ringWithdrawal: 6,
    ringEntry: 7,
    ringDelegate: 8,
    ringMerge: 9,
    multiTransfer: 10,
    ringDeposit: 11,
};
const BOUNDARY_TAGS = { entry: 0, transfer: 1, exit: 2 };
const addressEncoder = getAddressEncoder();
/** Payments one transfer carries: the widest shape's outputs, less the change output. */
export const MAX_TRANSFER_PAYMENTS = Math.max(...SPP_SUPPORTED_SHAPES.map((shape) => shape.outputs)) - 1;
/** Domain-separated sha256 over the fields in declaration order, each at a fixed width. */
export function intentHash(intent) {
    checkTransactionIntent(intent, (field) => new TransactionError("TRANSACTION_DESERIALIZE", { field: `intent.${field}` }));
    const hash = sha256.create();
    hash.update(new TextEncoder().encode(INTENT_DOMAIN));
    hash.update(Uint8Array.of(KIND_TAGS[intent.kind]));
    switch (intent.kind) {
        case "ringDelegate":
            hash.update(addressBytes(intent.ringProgramId));
            hash.update(addressBytes(intent.delegate));
            hash.update(Uint8Array.of(intent.cosigner === undefined ? 0 : 1));
            if (intent.cosigner !== undefined)
                hash.update(addressBytes(intent.cosigner));
            hash.update(intent.source.toBytes());
            hash.update(Uint8Array.of(intent.outputs.length));
            for (const output of intent.outputs) {
                hash.update(output.recipient.toBytes());
                hash.update(addressBytes(output.asset));
                hash.update(u64(output.amount));
            }
            break;
        case "transfer":
            hash.update(addressBytes(intent.asset));
            hash.update(u64(intent.amount));
            hash.update(intent.recipient.toBytes());
            break;
        case "multiTransfer":
            hash.update(addressBytes(intent.asset));
            hash.update(Uint8Array.of(intent.payments.length));
            for (const payment of intent.payments) {
                hash.update(u64(payment.amount));
                hash.update(payment.recipient.toBytes());
            }
            break;
        case "withdrawal":
            hash.update(addressBytes(intent.asset));
            hash.update(u64(intent.amount));
            hash.update(addressBytes(intent.recipient));
            break;
        case "split":
            hash.update(addressBytes(intent.asset));
            hash.update(Uint8Array.of(intent.numOutputs));
            hash.update(u64(intent.perOutputAmount));
            break;
        case "ringMerge":
            hash.update(addressBytes(intent.ringProgramId));
            hash.update(addressBytes(intent.outputTree));
            hash.update(addressBytes(intent.asset));
            hash.update(Uint8Array.of(intent.numInputs));
            hash.update(u64(intent.mergedAmount));
            break;
        case "merge":
            hash.update(addressBytes(intent.asset));
            hash.update(Uint8Array.of(intent.numInputs));
            hash.update(u64(intent.mergedAmount));
            break;
        case "ringTransfer":
            hash.update(addressBytes(intent.ringProgramId));
            hash.update(addressBytes(intent.asset));
            hash.update(u64(intent.amount));
            hash.update(intent.recipient.toBytes());
            hash.update(Uint8Array.of(BOUNDARY_TAGS[intent.boundary]));
            hash.update(u64(intent.defaultFunding));
            break;
        case "ringWithdrawal":
            hash.update(addressBytes(intent.ringProgramId));
            hash.update(addressBytes(intent.asset));
            hash.update(u64(intent.amount));
            hash.update(addressBytes(intent.recipient));
            break;
        case "ringEntry":
            hash.update(addressBytes(intent.ringProgramId));
            hash.update(addressBytes(intent.asset));
            hash.update(u64(intent.amount));
            break;
        case "ringDeposit":
            hash.update(addressBytes(intent.ringProgramId));
            hash.update(addressBytes(intent.asset));
            hash.update(u64(intent.amount));
            hash.update(intent.recipient.toBytes());
            break;
    }
    return hash.digest();
}
/** @internal Sol binds the recipient account, spl the recipient token account. */
export function withdrawalIntentRecipient(target) {
    return target.kind === "sol" ? target.recipient : target.recipientTokenAccount;
}
/** What an approval handler returns after showing the intent to its user. */
export function approveIntent(intent) {
    return Object.freeze({ intentHash: intentHash(intent) });
}
/** @internal */
export function checkIntentApproval(approval, intent, mismatch) {
    if (typeof approval !== "object" || approval === null)
        throw mismatch("intentHash");
    const expected = intentHash(intent);
    const got = approval.intentHash;
    if (!(got instanceof Uint8Array) || got.length !== 32 || !equalBytes(got, expected)) {
        throw mismatch("intentHash");
    }
}
/** @internal */
export function checkPreparedTransfer(prepared, intent, mismatch) {
    switch (intent.kind) {
        case "ringDelegate": {
            if (prepared.interfaceTransfers.length !== 0 ||
                !equalBytes(prepared.owner.toBytes(), intent.source.toBytes()))
                throw mismatch("source");
            if (prepared.inputs.some((input) => !input.isDummy() &&
                (!equalBytes(input.utxo.owner.ownerProofInputHash(), intent.source.signingPublicKey.ownerProofInputHash()) ||
                    input.utxo.ringProgramId !== intent.ringProgramId)))
                throw mismatch("inputs");
            const outputs = prepared.outputs
                .slice(prepared.senderOutputCount)
                .filter((output) => !output.isDummy());
            if (outputs.length !== intent.outputs.length)
                throw mismatch("outputs");
            for (const [index, wanted] of intent.outputs.entries()) {
                const actual = outputs[index];
                if (actual === undefined ||
                    actual.ownerAddress === undefined ||
                    !equalBytes(actual.ownerAddress.toBytes(), wanted.recipient.toBytes()) ||
                    actual.asset !== wanted.asset ||
                    actual.amount !== wanted.amount ||
                    actual.ringProgramId !== intent.ringProgramId)
                    throw mismatch("outputs");
            }
            for (const output of prepared.outputs.slice(0, prepared.senderOutputCount)) {
                if (!output.isDummy() &&
                    (output.ownerAddress === undefined ||
                        !equalBytes(output.ownerAddress.toBytes(), intent.source.toBytes()) ||
                        output.ringProgramId !== intent.ringProgramId))
                    throw mismatch("change");
            }
            return;
        }
        case "transfer":
            if (prepared.interfaceTransfers.length > 0)
                throw mismatch("settlements");
            checkRecipientOutputs(prepared, intent, undefined, mismatch);
            return;
        case "multiTransfer":
            if (prepared.interfaceTransfers.length > 0)
                throw mismatch("settlements");
            checkPaymentOutputs(prepared, intent, mismatch);
            return;
        case "withdrawal":
            checkSettlement(prepared, intent, mismatch);
            return;
        case "ringTransfer": {
            if (prepared.interfaceTransfers.length > 0)
                throw mismatch("settlements");
            const outputRing = intent.boundary === "exit" ? undefined : intent.ringProgramId;
            checkRecipientOutputs(prepared, intent, outputRing, mismatch);
            if (preparedDefaultFunding(prepared) !== intent.defaultFunding) {
                throw mismatch("defaultFunding");
            }
            return;
        }
        case "ringEntry":
            checkRingEntry(prepared, intent, mismatch);
            return;
        case "ringWithdrawal":
            checkSettlement(prepared, intent, mismatch);
            if (preparedDefaultFunding(prepared) !== 0n)
                throw mismatch("inputs");
            return;
        default:
            throw mismatch("kind");
    }
}
/** @internal */
export function checkTransactData(data, intent, mismatch) {
    if (intent.kind === "merge" || intent.kind === "ringMerge" || intent.kind === "ringDeposit")
        throw mismatch("kind");
    if (intent.kind === "withdrawal" || intent.kind === "ringWithdrawal") {
        const transfer = data.interfaceTransfers[0];
        if (data.interfaceTransfers.length !== 1 || transfer === undefined) {
            throw mismatch("settlements");
        }
        const expectedKind = intent.asset === SOL_MINT ? "solWithdrawal" : "splWithdrawal";
        if (transfer.kind !== expectedKind)
            throw mismatch("settlements");
        if (transfer.amount !== intent.amount)
            throw mismatch("amount");
        return;
    }
    if (data.interfaceTransfers.length > 0)
        throw mismatch("settlements");
}
function checkRecipientOutputs(prepared, intent, outputRing, mismatch) {
    const recipientBytes = intent.recipient.toBytes();
    let total = 0n;
    for (const output of prepared.outputs.slice(prepared.senderOutputCount)) {
        if (output.isDummy())
            continue;
        if (output.ownerAddress === undefined ||
            !equalBytes(output.ownerAddress.toBytes(), recipientBytes)) {
            throw mismatch("recipient");
        }
        if (output.asset !== intent.asset)
            throw mismatch("asset");
        if (output.ringProgramId !== outputRing)
            throw mismatch("ringProgramId");
        total += output.amount;
    }
    if (total !== intent.amount)
        throw mismatch("amount");
}
/** Each payment is one output, in order, and nothing else leaves the sender. */
function checkPaymentOutputs(prepared, intent, mismatch) {
    const outputs = prepared.outputs
        .slice(prepared.senderOutputCount)
        .filter((output) => !output.isDummy());
    if (outputs.length !== intent.payments.length)
        throw mismatch("payments");
    for (const [index, payment] of intent.payments.entries()) {
        const output = outputs[index];
        if (output === undefined ||
            output.ownerAddress === undefined ||
            !equalBytes(output.ownerAddress.toBytes(), payment.recipient.toBytes())) {
            throw mismatch("recipient");
        }
        if (output.asset !== intent.asset)
            throw mismatch("asset");
        if (output.ringProgramId !== undefined)
            throw mismatch("ringProgramId");
        if (output.amount !== payment.amount)
            throw mismatch("amount");
    }
}
function checkSettlement(prepared, intent, mismatch) {
    if (prepared.outputs.slice(prepared.senderOutputCount).some((output) => !output.isDummy())) {
        throw mismatch("outputs");
    }
    const transfer = prepared.interfaceTransfers[0];
    if (prepared.interfaceTransfers.length !== 1 || transfer === undefined) {
        throw mismatch("settlements");
    }
    if (transfer.isDeposit || transfer.amount !== intent.amount)
        throw mismatch("amount");
    if (transfer.kind === "sol") {
        if (intent.asset !== SOL_MINT)
            throw mismatch("asset");
        if (transfer.userSolAccount !== intent.recipient)
            throw mismatch("recipient");
    }
    else {
        if (transfer.mint !== intent.asset)
            throw mismatch("asset");
        if (transfer.tokenAccount !== intent.recipient)
            throw mismatch("recipient");
    }
}
function checkRingEntry(prepared, intent, mismatch) {
    if (prepared.interfaceTransfers.length > 0)
        throw mismatch("settlements");
    if (prepared.inputs.some((input) => input.utxo.ringProgramId !== undefined)) {
        throw mismatch("inputs");
    }
    const owner = prepared.owner.toBytes();
    for (const output of prepared.outputs.slice(0, prepared.senderOutputCount)) {
        if (output.isDummy())
            continue;
        if (output.ownerAddress === undefined ||
            !equalBytes(output.ownerAddress.toBytes(), owner) ||
            output.asset !== intent.asset ||
            output.ringProgramId !== undefined) {
            throw mismatch("change");
        }
    }
    let entered = 0n;
    for (const output of prepared.outputs.slice(prepared.senderOutputCount)) {
        if (output.isDummy())
            continue;
        if (output.ownerAddress === undefined ||
            !equalBytes(output.ownerAddress.toBytes(), owner) ||
            output.asset !== intent.asset ||
            output.ringProgramId !== intent.ringProgramId) {
            throw mismatch("outputs");
        }
        entered += output.amount;
    }
    if (entered !== intent.amount)
        throw mismatch("amount");
}
const U64_MAX = 0xffffffffffffffffn;
/** @internal Structural intents arrive from callers, no field is trusted before it is checked. */
export function checkTransactionIntent(intent, mismatch) {
    if (typeof intent !== "object" || intent === null)
        throw mismatch("kind");
    if (intent.kind !== "ringDelegate")
        checkMint(intent.asset, mismatch);
    switch (intent.kind) {
        case "ringDelegate":
            checkIntentFields(intent, ["kind", "ringProgramId", "delegate", "cosigner", "source", "outputs"], mismatch);
            checkAccount(intent.ringProgramId, "ringProgramId", mismatch);
            checkAccount(intent.delegate, "delegate", mismatch);
            if (intent.cosigner !== undefined)
                checkAccount(intent.cosigner, "cosigner", mismatch);
            checkShieldedRecipient(intent.source, mismatch);
            if (!Array.isArray(intent.outputs) ||
                intent.outputs.length < 1 ||
                intent.outputs.length > RING_AUTHORITY_MAX_WIDTH)
                throw mismatch("outputs");
            for (const output of intent.outputs) {
                if (typeof output !== "object" || output === null)
                    throw mismatch("outputs");
                checkIntentFields(output, ["recipient", "asset", "amount"], mismatch);
                checkShieldedRecipient(output.recipient, mismatch);
                checkMint(output.asset, mismatch);
                checkAmount(output.amount, mismatch);
            }
            return;
        case "transfer":
            checkIntentFields(intent, ["kind", "asset", "amount", "recipient"], mismatch);
            checkAmount(intent.amount, mismatch);
            checkShieldedRecipient(intent.recipient, mismatch);
            return;
        case "multiTransfer":
            checkIntentFields(intent, ["kind", "asset", "payments"], mismatch);
            if (!Array.isArray(intent.payments) ||
                intent.payments.length < 2 ||
                intent.payments.length > MAX_TRANSFER_PAYMENTS)
                throw mismatch("payments");
            for (const payment of intent.payments) {
                if (typeof payment !== "object" || payment === null)
                    throw mismatch("payments");
                checkIntentFields(payment, ["recipient", "amount"], mismatch);
                checkShieldedRecipient(payment.recipient, mismatch);
                checkAmount(payment.amount, mismatch);
            }
            return;
        case "withdrawal":
            checkIntentFields(intent, ["kind", "asset", "amount", "recipient"], mismatch);
            checkAmount(intent.amount, mismatch);
            checkAccount(intent.recipient, "recipient", mismatch);
            return;
        case "split":
            checkIntentFields(intent, ["kind", "asset", "numOutputs", "perOutputAmount"], mismatch);
            checkCount(intent.numOutputs, "numOutputs", mismatch);
            checkAmount(intent.perOutputAmount, mismatch);
            return;
        case "ringMerge":
            checkIntentFields(intent, ["kind", "ringProgramId", "outputTree", "asset", "numInputs", "mergedAmount"], mismatch);
            checkAccount(intent.ringProgramId, "ringProgramId", mismatch);
            checkAccount(intent.outputTree, "outputTree", mismatch);
            checkCount(intent.numInputs, "numInputs", mismatch);
            checkAmount(intent.mergedAmount, mismatch);
            return;
        case "merge":
            checkIntentFields(intent, ["kind", "asset", "numInputs", "mergedAmount"], mismatch);
            checkCount(intent.numInputs, "numInputs", mismatch);
            checkAmount(intent.mergedAmount, mismatch);
            return;
        case "ringTransfer":
            checkIntentFields(intent, ["kind", "ringProgramId", "asset", "amount", "recipient", "boundary", "defaultFunding"], mismatch);
            checkAccount(intent.ringProgramId, "ringProgramId", mismatch);
            checkAmount(intent.amount, mismatch);
            checkShieldedRecipient(intent.recipient, mismatch);
            if (!(intent.boundary in BOUNDARY_TAGS))
                throw mismatch("boundary");
            if (typeof intent.defaultFunding !== "bigint" ||
                intent.defaultFunding < 0n ||
                intent.defaultFunding > U64_MAX) {
                throw mismatch("defaultFunding");
            }
            return;
        case "ringWithdrawal":
            checkIntentFields(intent, ["kind", "ringProgramId", "asset", "amount", "recipient"], mismatch);
            checkAccount(intent.ringProgramId, "ringProgramId", mismatch);
            checkAmount(intent.amount, mismatch);
            checkAccount(intent.recipient, "recipient", mismatch);
            return;
        case "ringEntry":
            checkIntentFields(intent, ["kind", "ringProgramId", "asset", "amount"], mismatch);
            checkAccount(intent.ringProgramId, "ringProgramId", mismatch);
            checkAmount(intent.amount, mismatch);
            return;
        case "ringDeposit":
            checkIntentFields(intent, ["kind", "ringProgramId", "asset", "amount", "recipient"], mismatch);
            checkAccount(intent.ringProgramId, "ringProgramId", mismatch);
            checkAmount(intent.amount, mismatch);
            checkShieldedRecipient(intent.recipient, mismatch);
            return;
        default:
            throw mismatch("kind");
    }
}
function checkIntentFields(intent, fields, mismatch) {
    const allowed = new Set(fields);
    const extra = Reflect.ownKeys(intent).find((key) => typeof key !== "string" || !allowed.has(key));
    if (extra !== undefined)
        throw mismatch("shape");
}
/** @internal A forged or drifted authorization must fail here, never reach the prover. */
export function checkAuthorizedBinding(authorized, mismatch) {
    const intent = authorized.intent;
    checkTransactionIntent(intent, mismatch);
    if (!(authorized.owner instanceof ShieldedAddress))
        throw mismatch("owner");
    if (!Number.isInteger(authorized.senderOutputCount) ||
        authorized.senderOutputCount < 0 ||
        authorized.senderOutputCount > authorized.proofInputs.outputs.length) {
        throw mismatch("senderOutputCount");
    }
    for (const input of authorized.proofInputs.inputUtxos) {
        if (!input.isDummy() && input.utxo.ringProgramId !== undefined)
            throw mismatch("inputs");
    }
    const view = {
        outputs: authorized.proofInputs.outputs,
        senderOutputCount: authorized.senderOutputCount,
        interfaceTransfers: authorized.proofInputs.externalData.interfaceTransfers,
    };
    switch (intent.kind) {
        case "transfer":
            if (authorized.withdrawal !== undefined)
                throw mismatch("withdrawal");
            if (view.interfaceTransfers.length > 0)
                throw mismatch("settlements");
            checkRecipientOutputs(view, intent, undefined, mismatch);
            checkChangeOutputs(view, authorized.owner, intent.asset, mismatch);
            return;
        case "multiTransfer":
            if (authorized.withdrawal !== undefined)
                throw mismatch("withdrawal");
            if (view.interfaceTransfers.length > 0)
                throw mismatch("settlements");
            checkPaymentOutputs(view, intent, mismatch);
            checkChangeOutputs(view, authorized.owner, intent.asset, mismatch);
            return;
        case "withdrawal":
            checkSettlement(view, intent, mismatch);
            checkChangeOutputs(view, authorized.owner, intent.asset, mismatch);
            checkWithdrawalAccounts(authorized.withdrawal, intent, mismatch);
            return;
        case "split": {
            if (authorized.withdrawal !== undefined)
                throw mismatch("withdrawal");
            if (view.interfaceTransfers.length > 0)
                throw mismatch("settlements");
            const ownerBytes = authorized.owner.toBytes();
            let funded = 0;
            for (const output of view.outputs) {
                if (output.isDummy())
                    continue;
                if (output.ownerAddress === undefined ||
                    !equalBytes(output.ownerAddress.toBytes(), ownerBytes)) {
                    throw mismatch("recipient");
                }
                if (output.asset !== intent.asset)
                    throw mismatch("asset");
                if (output.ringProgramId !== undefined)
                    throw mismatch("ringProgramId");
                // Zero-amount slots are the split's padding, only funded parts count.
                if (output.amount === 0n)
                    continue;
                funded++;
                if (output.amount !== intent.perOutputAmount)
                    throw mismatch("amount");
            }
            if (funded !== intent.numOutputs)
                throw mismatch("numOutputs");
            return;
        }
        default:
            throw mismatch("kind");
    }
}
function checkChangeOutputs(view, owner, asset, mismatch) {
    const ownerBytes = owner.toBytes();
    for (const output of view.outputs.slice(0, view.senderOutputCount)) {
        if (output.isDummy())
            continue;
        if (output.ownerAddress === undefined ||
            !equalBytes(output.ownerAddress.toBytes(), ownerBytes) ||
            (output.asset !== asset && (output.asset !== SOL_MINT || output.amount !== 0n)) ||
            output.ringProgramId !== undefined) {
            throw mismatch("change");
        }
    }
}
function checkWithdrawalAccounts(withdrawal, intent, mismatch) {
    if (withdrawal === undefined)
        throw mismatch("withdrawal");
    if (withdrawal.kind === "sol") {
        if (intent.asset !== SOL_MINT)
            throw mismatch("asset");
        if (withdrawal.recipient !== intent.recipient)
            throw mismatch("recipient");
        return;
    }
    if (intent.asset === SOL_MINT || withdrawal.mint !== intent.asset)
        throw mismatch("asset");
    if (withdrawal.recipientTokenAccount !== intent.recipient)
        throw mismatch("recipient");
}
function checkMint(value, mismatch) {
    checkAccount(value, "asset", mismatch);
}
function checkAccount(value, field, mismatch) {
    if (typeof value !== "string" || !isAddress(value))
        throw mismatch(field);
}
function checkShieldedRecipient(recipient, mismatch) {
    if (!(recipient instanceof ShieldedAddress))
        throw mismatch("recipient");
}
function checkAmount(value, mismatch) {
    if (typeof value !== "bigint" || value < 1n || value > U64_MAX)
        throw mismatch("amount");
}
/** One byte in `intentHash`, a wider count would alias another approval. */
function checkCount(value, field, mismatch) {
    if (!Number.isInteger(value) || value < 1 || value > 255)
        throw mismatch(field);
}
function preparedDefaultFunding(prepared) {
    return prepared.inputs
        .filter((input) => !input.isDummy() && input.utxo.ringProgramId === undefined)
        .reduce((sum, input) => sum + input.utxo.amount, 0n);
}
function addressBytes(value) {
    return new Uint8Array(addressEncoder.encode(value));
}
function u64(value) {
    const bytes = new Uint8Array(8);
    new DataView(bytes.buffer).setBigUint64(0, value, true);
    return bytes;
}
