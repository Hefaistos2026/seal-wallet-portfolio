import { type Shape } from "../../interface/shape.js";
import { type Address, type Bytes16, type Bytes32, type CacheWrite, type Signature, type TransactOutput } from "../../interface/types.js";
import { X25519PublicKey } from "../../keypair/x25519.js";
import { ShieldedKeypair, type ShieldedAddress } from "../../keypair/shielded.js";
import { ViewingKey } from "../../keypair/viewing-key.js";
import { ProofInputUtxo, Utxo, type ProofOutputUtxo, type TreeId } from "../utxo.js";
import { type AssetRegistry } from "../asset.js";
export type { Shape };
export declare const SPP_SUPPORTED_SHAPES: readonly Readonly<{
    inputs: number;
    outputs: number;
}>[];
/**
 * The maximum number of sender-owned change outputs that lead a transfer: an
 * SPL change, then a SOL change. Recipients follow the change outputs present.
 */
export declare const SENDER_SLOT_COUNT = 2;
/** The BN254 scalar modulus, as the decimal literal Rust pins. */
export declare const BN254_MODULUS_DEC = "21888242871839275222246405745257275088548364400416034343698204186575808495617";
/**
 * A signed public amount as the field element a proof's public inputs carry: a
 * negative amount wraps around the BN254 modulus. Rust takes an `i64`, so the
 * range check here stands in for the type.
 */
export declare function signedToField(value: bigint): Bytes32;
/** The field element an asset mint contributes to a proof's public inputs. */
export declare function assetField(asset: Address): Bytes32;
export declare function canonicalShape(inputs: number, outputs: number): Shape;
/**
 * The proving system whose slot counts the padded transaction already matches.
 * Unlike `canonicalShape` this rounds nothing up: the counts are final by the
 * time a proof is assembled.
 */
export declare function exactShape(inputs: number, outputs: number): Shape;
export declare function resolveShape(inputs: number, outputs: number, declared?: Shape): Shape;
/**
 * The ciphertext ordinal that keys AES-CTR for the slot at `position`, the
 * counterpart of Rust `slot_ordinal`. Every published output of a confidential
 * transfer carries a ciphertext, so the ordinal is the output position. It is a
 * `u32` in the HKDF `info` string, and a wrapped value would reuse a
 * `(key, nonce)` pair across two slots.
 */
export declare function slotOrdinal(position: number): number;
export interface PublicAmounts {
    readonly sol?: bigint;
    readonly spl?: bigint;
}
export type SettlementTransfer = Readonly<{
    kind: "sol";
    isDeposit: boolean;
    amount: bigint;
    userSolAccount: Address;
}> | Readonly<{
    kind: "spl";
    mint: Address;
    isDeposit: boolean;
    amount: bigint;
    tokenAccount: Address;
    splInterfaceBump: number;
}>;
export interface InputUtxoContext {
    readonly index: number;
    readonly utxoHash: Bytes32;
    readonly nullifier: Bytes32;
}
export interface ExternalData {
    readonly instructionDiscriminator: number;
    readonly expiryUnixTs: bigint;
    readonly interfaceTransfers: readonly SettlementTransfer[];
    readonly dataHash?: Bytes32;
    readonly ringDataHash?: Bytes32;
    readonly txViewingPublicKey: X25519PublicKey;
    readonly salt: Bytes16;
    readonly outputs: readonly TransactOutput[];
    readonly resolvedOwnerTags: readonly Bytes32[];
    readonly messages: readonly Readonly<{
        viewTag: Bytes32;
        data: Uint8Array;
    }>[];
    hash(): Bytes32;
    withInterfaceTransfer(transfer: SettlementTransfer): ExternalData;
    withInterfaceTransfers(transfers: readonly SettlementTransfer[]): ExternalData;
}
/**
 * What a caller must supply, the counterpart of Rust `ExternalData::new`. The
 * interface transfers, optional hashes, and expiry carry Rust's defaults, so a
 * confidential transfer names only the fields it actually has.
 */
export interface ExternalDataInit {
    readonly instructionDiscriminator?: number;
    readonly expiryUnixTs?: bigint;
    readonly interfaceTransfers?: readonly SettlementTransfer[];
    readonly dataHash?: Bytes32;
    readonly ringDataHash?: Bytes32;
    readonly txViewingPublicKey: X25519PublicKey;
    readonly salt: Bytes16;
    readonly outputs: readonly TransactOutput[];
    readonly resolvedOwnerTags: readonly Bytes32[];
    readonly messages: readonly Readonly<{
        viewTag: Bytes32;
        data: Uint8Array;
    }>[];
}
export declare function createExternalData(input: ExternalDataInit): ExternalData;
/**
 * A spent UTXO or reserved address carrying the nullifier public key rather
 * than the secret, for callers that hash a transaction they cannot sign.
 * `createInputUtxo` builds one, and a `ProofInputUtxo` is one too.
 */
export interface InputUtxo {
    /**
     * Set only for an address input: the address it reserves, which is the
     * nullifier it publishes. `createEncryptedTransaction` rederives it from
     * the other fields and refuses a mismatch. Absent for state spends and
     * padding.
     */
    readonly addressNullifier?: Bytes32 | undefined;
    readonly utxo: Utxo;
    readonly nullifierPublicKey: Bytes32;
    /** The tree the UTXO is spent from. */
    readonly treeId: TreeId;
    readonly ringDataHash?: Bytes32;
    readonly dataHash?: Bytes32;
    hash(): Bytes32;
    isDummy(): boolean;
}
export declare function createInputUtxo(input: Readonly<{
    utxo: Utxo;
    nullifierPublicKey: Bytes32;
    /** Defaults to `DEFAULT_TREE_ID`, the one live tree. */
    treeId?: TreeId;
    ringDataHash?: Bytes32;
    dataHash?: Bytes32;
    /**
     * Builds an address input: the address `ProofInputUtxo.address` derives
     * from the owner, the seed in `utxo.blinding` and the tree. Every other
     * field must match that derivation, or this throws the code of the first
     * field that does not.
     */
    addressNullifier?: Bytes32;
}>): InputUtxo;
export interface PrivateTxHashInput {
    readonly inputHashes: readonly Bytes32[];
    readonly outputHashes: readonly Bytes32[];
    /**
     * One per input slot: the public nullifier of each address slot, which is
     * the compressed address, and zero for spends and padding. Omitted means a
     * chain of zeros of the same length.
     */
    readonly addressNullifiers?: readonly Bytes32[];
    /**
     * The private transaction blinding, `privateTxBlinding(firstNullifier,
     * secret)`. Every other preimage element is public or computable, so
     * without it an observer could test candidate input hashes against the
     * published value.
     */
    readonly blinding: Bytes32;
}
/**
 * The value a transact proof publishes: `Poseidon(nz(inputs), nz(outputs),
 * nz(address nullifiers), blinding)`, where `nz` is `nonZeroHashChain`. The
 * circuit reads one address nullifier per input slot, so a set of any other
 * length is refused.
 */
export declare function privateTxHash(input: PrivateTxHashInput): Bytes32;
export declare function privateTxAddressChain(input: Pick<PrivateTxHashInput, "inputHashes" | "addressNullifiers">): Bytes32;
export declare function sppPrivateTxHashInput(proofInputs: SppProofInputs): PrivateTxHashInput;
export interface EncryptedTransaction {
    readonly inputs: readonly InputUtxo[];
    readonly outputs: readonly ProofOutputUtxo[];
    readonly externalData: ExternalData;
    /** The tree the outputs are appended to. */
    readonly outputTreeId: TreeId;
    /** The private transaction blinding the hash folds in last. */
    readonly privateTxBlinding: Bytes32;
    hash(): Bytes32;
}
export declare function createEncryptedTransaction(input: Readonly<{
    inputs: readonly InputUtxo[];
    outputs: readonly ProofOutputUtxo[];
    externalData: ExternalData;
    outputTreeId: TreeId;
    privateTxBlinding: Bytes32;
}>): EncryptedTransaction;
/**
 * The trees one proof spends from, in the order the inputs first name them.
 * Mirrors Rust `input_tree_ids`: a transact permits `MAX_INPUT_TREES` trees,
 * and inputs from different trees may interleave.
 */
export declare function inputTreeIds(inputs: readonly ProofInputUtxo[]): readonly TreeId[];
/** The one tree a rail that publishes a single input tree spends from: merge. */
export declare function singleInputTreeId(inputs: readonly ProofInputUtxo[]): TreeId;
export interface CacheAccounts {
    readonly read?: Address;
    readonly write?: Address;
}
export type CacheWriteRefusal = Readonly<{
    reason: "withoutWriteCache";
    index: number;
}> | Readonly<{
    reason: "paddingOutput";
    index: number;
}> | Readonly<{
    reason: "fractionalSlot";
    index: number;
    slot: number;
}> | Readonly<{
    reason: "slotOutOfRange";
    index: number;
    slot: number;
}> | Readonly<{
    reason: "duplicateSlot";
    index: number;
    slot: number;
}> | Readonly<{
    reason: "unusedWriteCache";
}>;
export declare function cacheWriteSlots(outputs: readonly ProofOutputUtxo[], cache: Address | undefined, refuse: (refusal: CacheWriteRefusal) => Error): readonly CacheWrite[];
export declare function cacheBoundExternalDataHash(externalData: ExternalData, writeSlots: readonly CacheWrite[], writeCache: Address | undefined): Bytes32;
export declare function transactMessageHash(privateTxHash: Bytes32, externalDataHash: Bytes32): Bytes32;
export declare class SppProofInputs {
    #private;
    readonly payer: Address;
    readonly inputUtxos: readonly ProofInputUtxo[];
    readonly outputs: readonly ProofOutputUtxo[];
    readonly externalData: ExternalData;
    /**
     * The private root of this proof's blinding family. It reaches the prover
     * and nothing else: the derived output seed is what bundles disclose.
     */
    readonly blindingSeed: Bytes32;
    /** The tree the outputs are appended to. */
    readonly outputTreeId: TreeId;
    readonly cacheAccounts: CacheAccounts;
    constructor(input: Readonly<{
        payer: Address;
        inputUtxos: readonly ProofInputUtxo[];
        outputs: readonly ProofOutputUtxo[];
        externalData: ExternalData;
        blindingSeed: Bytes32;
        outputTreeId: TreeId;
        cacheAccounts?: CacheAccounts;
    }>);
    withReadCache(cache: Address): SppProofInputs;
    withWriteCache(cache: Address): SppProofInputs;
    checkShape(): Shape;
    /** The trees the inputs are spent from, in the order they name them. */
    inputTreeIds(): readonly TreeId[];
    /**
     * The published nullifier of input slot 0, which the circuit derives every
     * output blinding and the private transaction blinding from. Slot 0 must be
     * a state spend or reserved address.
     */
    firstNullifier(): Bytes32;
    /** The seed a reader needs to recover every output blinding; safe to disclose. */
    outputBlindingSeed(): Bytes32;
    /** The blinding the private transaction hash folds in; never disclosed. */
    privateTxBlinding(): Bytes32;
    inputUtxoHashes(): readonly Bytes32[];
    inputContexts(): readonly InputUtxoContext[];
    /**
     * The nullifiers that need a non-inclusion proof without a state proof:
     * every reserved address, padding slot and cached input.
     */
    dummyNullifiers(): readonly Bytes32[];
    /** The private transaction hash the proof publishes. */
    privateTxHash(): Bytes32;
    /**
     * The digest the owners sign: `sha256(privateTxHash || externalDataHash)`,
     * where the external data hash includes the cache write, as the proof
     * publishes it.
     */
    messageHash(): Bytes32;
}
export type WithdrawalTarget = Readonly<{
    kind: "sol";
    recipient: Address;
}> | Readonly<{
    kind: "spl";
    recipientTokenAccount: Address;
    splTokenInterface: Address;
    splInterfaceBump: number;
}>;
export declare const WithdrawalTarget: Readonly<{
    sol(input: Readonly<{
        recipient: Address;
    }>): Extract<WithdrawalTarget, {
        kind: "sol";
    }>;
    spl(input: Readonly<{
        recipientTokenAccount: Address;
        splTokenInterface: Address;
        splInterfaceBump: number;
    }>): Extract<WithdrawalTarget, {
        kind: "spl";
    }>;
}>;
export interface PreparedTransfer {
    /** `"opaque"` names no private input owner in the padding tags. */
    readonly ownerMode: "signed" | "opaque";
    readonly owner: ShieldedAddress;
    readonly inputs: readonly ProofInputUtxo[];
    readonly outputs: readonly ProofOutputUtxo[];
    readonly firstNullifier: Bytes32;
    /** The private root seed; only the prover request may carry it. */
    readonly blindingSeed: Bytes32;
    /** The trees the inputs are spent from, in first-use order. */
    readonly inputTreeIds: readonly TreeId[];
    /** The tree the outputs are appended to. */
    readonly outputTreeId: TreeId;
    readonly shape: Shape;
    readonly payer: Address;
    readonly interfaceTransfers: readonly SettlementTransfer[];
    /** Leading outputs the sender owns, Rust `PreparedOutputLayout::sender_output_count`. */
    readonly senderOutputCount: number;
    /** Pads unused slots with compact padding instead of random dummies. */
    readonly compactPadding?: boolean;
    /** The seed the sender-side bundles disclose so a reader recovers every output blinding. */
    outputBlindingSeed(): Bytes32;
    proofOutputs(): readonly ProofOutputUtxo[];
    /** Mirrors Rust `RecordSlots::append`: places the velocity record after the real inputs and at `recordSlot` among the outputs. */
    withAppendedSlot(extension: RecordSlotExtension): PreparedTransfer;
    /** Ring transacts bind the auditor message and the `RING_TRANSACT` tag into the external data hash. */
    finalize(input: Readonly<{
        txViewingPublicKey: X25519PublicKey;
        salt: Bytes16;
        payload: readonly (Readonly<{
            viewTag: Bytes32;
            data: Uint8Array;
        }> | undefined)[];
        messages?: readonly Readonly<{
            viewTag: Bytes32;
            data: Uint8Array;
        }>[];
        instructionDiscriminator?: number;
    }>): SppProofInputs;
}
export type RecordSlotExtension = Readonly<{
    shape: Shape;
    /** The output slot the record takes; slots between the transfer's outputs and it are padding. */
    recordSlot: number;
    input: ProofInputUtxo;
    output: ProofOutputUtxo;
}>;
export declare class ConfidentialTransfer {
    #private;
    /**
     * Like the constructor, but pads unused slots with compact padding instead of
     * random dummies. Compact padding is left out of the instruction and costs no
     * nullifier account, queue entry or tree leaf, but the transfer then reveals
     * its real input and output counts. Mirrors Rust `new_compact`.
     */
    static compact(owner: ShieldedAddress, inputs: readonly ProofInputUtxo[], feePayer: Address): ConfidentialTransfer;
    constructor(owner: ShieldedAddress, inputs: readonly ProofInputUtxo[], feePayer: Address);
    /**
     * The tree the outputs are appended to; `DEFAULT_TREE_ID` unless set.
     * Mirrors Rust `with_output_tree_id`.
     */
    withOutputTreeId(outputTreeId: TreeId): this;
    /** Selects the cheapest shape with keys for an in-circuit owner signature. */
    withConfidentialEddsaShape(): this;
    withShape(shape: Shape): this;
    /** Binds the change and every `send` to one ring, mirrors Rust `with_ring_program_id`. */
    withRingProgramId(ringProgramId: Address): this;
    /** The UTXO joins the ring of the transfer, the default ring without one. */
    send(recipient: ShieldedAddress, asset: Address, amount: bigint): void;
    /** The UTXO leaves the transfer ring for the default ring. Mirrors Rust `send_default_ring`. */
    sendDefaultRing(recipient: ShieldedAddress, asset: Address, amount: bigint): void;
    sendToRing(recipient: ShieldedAddress, asset: Address, amount: bigint, ringProgramId: Address): void;
    withdraw(asset: Address, amount: bigint, target: WithdrawalTarget): void;
    prepare(): PreparedTransfer;
    /**
     * Keypair shortcut: seal every real slot under the owner's own viewing key in
     * one step. The keys rail is `prepare`, `encryptConfidentialTransfer` over the
     * key `ShieldedKeys.transactionKeys` returns, then `PreparedTransfer.finalize`.
     */
    sign(keypair: ShieldedKeypair, assets: AssetRegistry): SppProofInputs;
}
export declare function prepareRingAuthorityTransfer(input: Readonly<{
    owner: ShieldedAddress;
    inputs: readonly ProofInputUtxo[];
    outputs: readonly Readonly<{
        recipient: ShieldedAddress;
        asset: Address;
        amount: bigint;
    }>[];
    payer: Address;
    ringProgramId: Address;
    outputTreeId: TreeId;
}>): PreparedTransfer;
/**
 * Encode each real output as its own confidential ciphertext, keyed to that
 * output's owner viewing key, at `slotIndex == output position`. Dummy outputs
 * yield `undefined`; the transfer builder fills those positions with a
 * length-matched random ciphertext under the sender's tag.
 */
export declare function encodeConfidentialSlots(outputs: readonly ProofOutputUtxo[], assets: AssetRegistry | undefined, tx: ViewingKey, salt: Bytes16): readonly (Readonly<{
    viewTag: Bytes32;
    data: Uint8Array;
}> | undefined)[];
/**
 * The exact ciphertext byte length of a real confidential slot, derived by
 * encoding a throwaway output through the same path. This keeps dummy slots
 * byte-length-indistinguishable from real ones without pinning a brittle constant.
 */
export declare function dummyCiphertextLength(salt: Bytes16): number;
export interface OutputContext {
    readonly hash: Bytes32;
    readonly tree: Address;
    /** Raw id `hash` folds in, present when the indexer reported it. */
    readonly treeId?: number;
    readonly leafIndex: bigint;
}
export interface OutputSlot {
    readonly viewTag: Bytes32;
    readonly outputContext: OutputContext;
    readonly payload: Uint8Array;
}
export interface IndexedShieldedTransaction {
    readonly slot: bigint;
    readonly txSignature: Signature;
    readonly eventIndex?: number;
    readonly txViewingPublicKey?: X25519PublicKey;
    readonly salt?: Bytes16;
    readonly outputSlots: readonly OutputSlot[];
    readonly messages: readonly Readonly<{
        viewTag: Bytes32;
        data: Uint8Array;
    }>[];
    readonly nullifiers: readonly Bytes32[];
    readonly proofless: boolean;
    readonly ringConfig?: Address;
    readonly ringProgramId?: Address;
}
