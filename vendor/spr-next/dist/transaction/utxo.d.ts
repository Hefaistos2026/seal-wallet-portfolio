import type { Address, Bytes32 } from "../interface/types.js";
import { type NullifierKey } from "../keypair/nullifier-key.js";
import { ShieldedPublicKey } from "../keypair/public-key.js";
import type { ShieldedAddress, ShieldedKeypair } from "../keypair/shielded.js";
import { Data } from "./data.js";
import { Mint } from "./asset.js";
export type Blinding = Bytes32;
export interface UtxoInit {
    readonly owner: ShieldedPublicKey;
    readonly asset: Address;
    readonly mint?: Mint;
    readonly amount: bigint;
    readonly blinding: Blinding;
    readonly data?: Data;
    readonly ringProgramId?: Address;
}
/**
 * The ring binding a reconstructed UTXO carries, given the id its reader was
 * configured with. A reader that supplies none cannot bind ring data to a
 * policy nobody can enforce, so a payload carrying ring data is refused; a
 * payload carrying none drops the id rather than committing to a ring the
 * plaintext never mentioned. Mirrors Rust `resolve_ring_program_id`.
 */
export declare function resolveRingProgramId(ringProgramId: Address | undefined, data: Data): Address | undefined;
export { outputBlindingSeed, privateTxBlinding, transactOutputBlinding, } from "../keypair/transact/index.js";
/**
 * The tree id an output or input is hashed under. The raw `u16` id enters the
 * commitment as its own field, so equal UTXOs in different trees have distinct
 * hashes and nullifiers. Mirrors the Rust `tree_id: u16` context parameter.
 */
export type TreeId = number;
/** The one range check every tree id passes: a `u16`, the width the tree account stores. */
export declare function checkedTreeId(treeId: TreeId): TreeId;
/**
 * Blinding SPP derives for the proofless `deposit` output landing at
 * `leafIndex` in `tree`. Mirrors Rust `deposit_blinding`. `(tree, leafIndex)`
 * does not repeat, so no two deposits share a blinding, a UTXO hash, or a
 * nullifier. Clients read the blinding from the indexer; recompute it here only
 * to check an indexed record.
 */
export declare function depositBlinding(tree: Address, leafIndex: bigint): Blinding;
/** The body a UTXO commitment covers, plus the tree it is hashed under. */
export interface UtxoCommitmentInput {
    readonly owner: Bytes32;
    readonly asset: Address;
    readonly amount: bigint;
    readonly blinding: Bytes32;
    readonly treeId: TreeId;
    readonly dataHash?: Bytes32;
    readonly ringDataHash?: Bytes32;
    readonly ringProgramId?: Address;
}
export declare function ownerUtxoHash(ownerHash: Bytes32, blinding: Bytes32): Bytes32;
export declare function ownerUtxoHash(input: UtxoCommitmentInput): Bytes32;
export declare class Utxo {
    readonly owner: ShieldedPublicKey;
    readonly asset: Address;
    /** Registry-validated address/id pair, retained when supplied. */
    readonly mint?: Mint;
    readonly amount: bigint;
    readonly blinding: Blinding;
    readonly data: Data;
    readonly ringProgramId?: Address;
    constructor(input: UtxoInit);
    /** The commitment of this UTXO in tree `treeId`, under the owner's nullifier public key. */
    proofInput(nullifierPublicKey: Bytes32, treeId: TreeId, dataHash?: Bytes32, ringDataHash?: Bytes32): Readonly<{
        hash(): Bytes32;
    }>;
    hash(nullifierPublicKey: Bytes32, treeId: TreeId, dataHash?: Bytes32, ringDataHash?: Bytes32): Bytes32;
    nullifier(utxoHash: Bytes32, nullifierKey: NullifierKey): Bytes32;
}
/**
 * A UTXO as the circuit consumes it: its fields and the nullifier public key
 * that closes its commitment and the nullifier that spending it publishes.
 *
 * The nullifier is derived by whoever holds the nullifier secret (see
 * `ShieldedKeys.derive`) and carried here as a value, so this type never
 * holds a secret and can cross any boundary, including the wire to a remote
 * key holder. The secret itself enters only the prover witness.
 */
export declare class ProofInputUtxo {
    #private;
    readonly utxo: Utxo;
    readonly nullifierPublicKey: Bytes32;
    /** The tree the UTXO is spent from. */
    readonly treeId: TreeId;
    readonly dataHash?: Bytes32;
    readonly ringDataHash?: Bytes32;
    readonly cacheSlot?: number;
    /**
     * The nullifier an address input publishes, which is the reserved address;
     * absent for state spends and padding. A copy taken at construction, so a
     * spread of this input keeps it; the SDK revalidates the input itself
     * wherever it hashes or proves the slot.
     */
    readonly addressNullifier?: Bytes32;
    constructor(input: Readonly<{
        utxo: Utxo;
        nullifierPublicKey: Bytes32;
        nullifier: Bytes32;
        treeId?: TreeId;
        dataHash?: Bytes32;
        ringDataHash?: Bytes32;
        cacheSlot?: number;
        /** Compact padding: a dummy that publishes nullifier 0 and is left out of the instruction. */
        compact?: boolean;
        /**
         * An address input: reserves an address without spending a state leaf.
         * `ProofInputUtxo.address` builds one; the constructor refuses any
         * other field set.
         */
        address?: boolean;
    }>);
    /**
     * Reserves an address scoped to a signing owner, a seed and a tree: the
     * slot publishes the address as its nullifier with a non-inclusion proof
     * and spends no state leaf. Only the default confidential transfer proves
     * it. The owner must be an Ed25519 or PDA key. The seed must be a
     * canonical BN254 field value, below the field modulus, and should include
     * the application's program id and the account identifier, so no other
     * program or account derives the same address. Mirrors Rust
     * `SppProofInputUtxo::new_address`.
     */
    static address(owner: ShieldedPublicKey, seed: Bytes32, treeId?: TreeId): ProofInputUtxo;
    /** Derives the nullifier locally; the key never leaves this call. */
    static fromKeypair(utxo: Utxo, keypair: Pick<ShieldedKeypair, "nullifierKey">, hashes?: Readonly<{
        dataHash?: Bytes32;
        ringDataHash?: Bytes32;
    }>, treeId?: TreeId): ProofInputUtxo;
    /** Derives the nullifier locally from a caller-held key, which stays the caller's. */
    static fromNullifierKey(utxo: Utxo, nullifierKey: NullifierKey, hashes?: Readonly<{
        dataHash?: Bytes32;
        ringDataHash?: Bytes32;
    }>, treeId?: TreeId): ProofInputUtxo;
    /** An unused slot, hashed under `treeId` like a real input. */
    static dummy(blinding?: import("../keypair/bytes.js").Bytes32, treeId?: TreeId): ProofInputUtxo;
    /**
     * Compact padding in `treeId`: a dummy over blinding 0 that publishes
     * nullifier 0, so the instruction leaves it out and SPP creates nothing for
     * it. The circuit still checks non-inclusion of its derived `nullifier()`,
     * so it needs a non-inclusion proof like any dummy. It cannot fill input
     * slot 0. Mirrors Rust `SppProofInputUtxo::compact`.
     */
    static compact(treeId?: TreeId): ProofInputUtxo;
    /**
     * Rebinds a dummy to another tree and recomputes its zero-key nullifier.
     * A real input's nullifier must be derived by `ShieldedKeys` for that tree.
     */
    withTreeId(treeId: TreeId): ProofInputUtxo;
    isDummy(): boolean;
    isCompact(): boolean;
    /** Whether this slot reserves an address rather than spending a UTXO. */
    isAddress(): boolean;
    /** Whether the slot needs a state inclusion proof: a real, uncached spend. */
    requiresInclusion(): boolean;
    /**
     * Checks an address input's fields and zero-key nullifier before it is
     * built, hashed or proved. Each failure has its own code. Mirrors Rust
     * `SppProofInputUtxo::validate_address`.
     */
    validateAddress(): void;
    withCacheSlot(slot: number): ProofInputUtxo;
    /**
     * A zero owner is not a parseable key, so a zero-owner input can only stand
     * for an unused slot. Every other field must be zero as well: the circuit
     * treats the slot as absent, and anything carried here would be committed
     * under an owner hash no key can reproduce.
     *
     * `ringProgramId` is checked for presence rather than for a zero value,
     * unlike the two hashes: the zero address commits to `pk_field(0)`, a
     * non-zero field, so it is carried rather than absent.
     *
     * The nullifier public key is a zero sentinel, not the public key derived
     * from a zero secret; dummy slots omit it from the circuit. The nullifier
     * must be the zero-key derivation for this exact tree-bound dummy commitment.
     */
    checkCanonicalDummy(): void;
    hash(): Bytes32;
    nullifier(): Bytes32;
    /**
     * The nullifier the instruction and the public input carry for this slot:
     * 0 for compact padding, the derived `nullifier()` otherwise. Mirrors Rust
     * `published_nullifier`.
     */
    publishedNullifier(): Bytes32;
}
export interface ProofOutputUtxo {
    readonly ownerAddress?: ShieldedAddress;
    readonly asset: Address;
    /** Registry-validated address/id pair for encryption without a registry lookup. */
    readonly mint?: Mint;
    readonly amount: bigint;
    readonly blinding: Bytes32;
    readonly ringProgramId?: Address;
    readonly ringDataHash?: Bytes32;
    readonly dataHash?: Bytes32;
    readonly ownerTag?: Bytes32;
    readonly data: Data;
    readonly cacheSlot?: number;
    /** Compact padding: a dummy that publishes hash 0 and is left out of the instruction. */
    readonly compact?: boolean;
    ownerHash(): Bytes32;
    /** The commitment of this output in `outputTreeId`, the tree it is appended to. */
    hash(outputTreeId: TreeId): Bytes32;
    isDummy(): boolean;
    isCompact(): boolean;
    /**
     * Attach application data and its commitment. SPP commits `dataHash`
     * unchecked: nothing verifies that it hashes `utxoData`, so a reader must
     * recompute it under the application's encoding before trusting the payload,
     * and must reject non-empty data with a zero `dataHash`, which no owner
     * authorized.
     */
    withUtxoData(utxoData: Uint8Array, dataHash: Bytes32): ProofOutputUtxo;
    /**
     * A memo rides in the recipient's UTXO but no commitment covers it, so unlike
     * the data setter above it leaves `dataHash` alone.
     */
    withMemo(memo: Uint8Array): ProofOutputUtxo;
    /** Binds the UTXO to a ring, only that ring's transact can spend it. */
    withRingProgramId(ringProgramId: Address): ProofOutputUtxo;
    withCacheSlot(slot: number): ProofOutputUtxo;
}
export interface ProofOutputInit {
    readonly ownerAddress?: ShieldedAddress;
    readonly asset: Address;
    readonly mint?: Mint;
    readonly amount: bigint;
    readonly blinding?: Bytes32;
    readonly ringProgramId?: Address;
    readonly ringDataHash?: Bytes32;
    readonly dataHash?: Bytes32;
    readonly ownerTag?: Bytes32;
    readonly data?: Data;
    readonly cacheSlot?: number;
    readonly compact?: boolean;
}
export declare function createProofOutput(input: ProofOutputInit): ProofOutputUtxo;
