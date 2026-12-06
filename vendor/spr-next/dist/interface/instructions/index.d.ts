import { type AccountMeta, type Instruction, type TransactionSigner } from "@solana/kit";
import type { NullifierTreeParams } from "../program.js";
import { type Address, type AssetDeposit, type CircuitId, type CreateCacheData, type DepositAsset, type InputUtxo, type MergeTransactInstructionData, type DepositSplAccounts, type TransactInstructionData, type TreeContext, type TransactWithdrawal, type TreeFeeSchedule } from "../types.js";
export declare const SYSTEM_PROGRAM: Address<"11111111111111111111111111111111">;
export type { MergeOutputEncryption, MergeTransactInstructionData } from "../types.js";
export type SignerAccount = Address | TransactionSigner;
export interface CacheWriteAccounts {
    readonly cache: Address;
    readonly writer: SignerAccount;
}
export interface TransactCacheAccounts {
    readonly readCache?: Address;
    readonly writeCache?: CacheWriteAccounts;
}
export declare const TransactCacheAccounts: Readonly<{
    read(cache: Address): TransactCacheAccounts;
    write(input: CacheWriteAccounts): TransactCacheAccounts;
    readAndWrite(readCache: Address, write: CacheWriteAccounts): TransactCacheAccounts;
}>;
export declare function signerAddress(account: SignerAccount): Address;
export declare function meta(account: SignerAccount, isSigner: boolean, isWritable: boolean): AccountMeta;
export declare function instruction(data: Uint8Array, accounts: readonly AccountMeta[], programAddress?: Address): Instruction;
export declare function tagged(tag: number, payload?: Uint8Array): Uint8Array;
export declare function createAssetCounterInstruction(input: Readonly<{
    authority: SignerAccount;
}>): Promise<Instruction>;
export declare function createAssociatedTokenAccountInstruction(input: Readonly<{
    payer: SignerAccount;
    owner: Address;
    mint: Address;
    tokenProgram?: Address | null;
}>): Promise<Instruction>;
export declare function createSplInterfaceInstruction(input: Readonly<{
    authority: SignerAccount;
    mint: Address;
    tokenProgram?: Address | null;
}>): Promise<Instruction>;
/**
 * Mirrors Rust `CreateTree::instructions`. The tree PDA is allocated in
 * `TREE_ALLOCATION_STEP` chunks, so creation is `TREE_CREATION_STEP_COUNT`
 * identical instructions that must land in one transaction. `treeId` has to be
 * the protocol config's `nextTreeId`. `fees` defaults to `defaultTreeFees()`.
 */
export declare function createTreeInstructions(input: Readonly<{
    payer: SignerAccount;
    authority: SignerAccount;
    treeId: number;
    nullifierTreeParams?: NullifierTreeParams;
    fees?: TreeFeeSchedule;
}>): Promise<Instruction[]>;
interface DepositLayout {
    readonly hasSol: boolean;
    readonly splGroups: readonly DepositSplAccounts[];
}
export declare function depositLayout(deposits: readonly Readonly<{
    asset: DepositAsset;
}>[]): DepositLayout;
export declare function depositAssetIndex(layout: DepositLayout, deposit: Readonly<{
    asset: DepositAsset;
}>): number;
export declare function depositAccounts(tree: Address, depositor: SignerAccount, layout: DepositLayout, ringAuth?: Address): Promise<Readonly<{
    accounts: AccountMeta[];
    splInterfaceBumps: number[];
}>>;
export declare function depositInstruction(input: Readonly<{
    tree: Address;
    depositor: SignerAccount;
    deposits: readonly AssetDeposit[];
}>): Promise<Instruction>;
/**
 * One writable nullifier PDA per nullifier, preserving input order.
 */
export declare function nullifierPdaAccounts(inputTree: Address, nullifiers: readonly Uint8Array[]): Promise<AccountMeta[]>;
export declare function checkTransactCacheAccounts(circuit: CircuitId, cache: TransactCacheAccounts | undefined): void;
/** The accounts and data of a single-tree `transact` instruction. */
export interface TransactAccountsInput {
    readonly payer: SignerAccount;
    readonly inputTree: Address;
    readonly outputTree: Address;
    /**
     * The Ed25519 and PDA owners of real inputs and of outputs that carry data,
     * in proof signer-vector order, listed as readonly signers right after the
     * nullifier PDAs. An owner that also pays is listed here too: paying alone
     * authorizes no spend, so a sponsor can pay for a spend it does not own.
     */
    readonly ownerSigners: readonly SignerAccount[];
    readonly withdrawal?: TransactWithdrawal;
    readonly cache?: TransactCacheAccounts;
    readonly data: TransactInstructionData;
}
/** Mirrors Rust `Transact::instruction`. */
export declare function transactInstruction(input: TransactAccountsInput): Promise<Instruction>;
/**
 * Mirrors Rust `Transact::cpi_accounts`: the `transactInstruction` accounts
 * with the calling program's signing PDAs listed, readonly and unsigned,
 * after the owner signers and before the withdrawal and cache accounts. The
 * program signs for those PDAs inside its CPI.
 *
 * @experimental
 */
export declare function transactCpiAccounts(input: TransactAccountsInput & Readonly<{
    signerPdas: readonly Address[];
}>): Promise<readonly AccountMeta[]>;
/**
 * Mirrors Rust `RingTransact::instruction`. `ringAuth` is unsigned here, the ring
 * program signs it inside its CPI. `inputs` are the payload's spent inputs. The
 * input trees, then one nullifier PDA per input under its own tree, follow the
 * fixed prefix ending in `ringAuth`.
 */
export declare function ringTransactAccounts(input: Readonly<{
    payer: SignerAccount;
    /** One per tree context, in context order. */
    inputTrees: readonly Address[];
    outputTree: Address;
    ringAuth: Address;
    inputs: readonly InputUtxo[];
    treeContexts: readonly TreeContext[];
    ownerSigners?: readonly SignerAccount[];
    withdrawal?: TransactWithdrawal;
    cache?: TransactCacheAccounts;
}>): Promise<readonly AccountMeta[]>;
export declare function createProtocolConfigInstruction(input: Readonly<{
    authority: SignerAccount;
    protocolAuthority: Address;
    treeCreationAuthority: Address;
    treeCreationIsPermissionless: boolean;
    foresterAuthority: Address;
    ringCreationAuthority: Address;
    ringActivationIsPermissionless: boolean;
    splInterfaceCreationIsPermissionless: boolean;
    feeAuthority: Address;
}>): Promise<Instruction>;
export type ProtocolConfigUpdate = Readonly<{
    field: "protocolAuthority";
    value: SignerAccount;
}> | Readonly<{
    field: "treeCreationAuthority";
    value: Address;
}> | Readonly<{
    field: "foresterAuthority";
    value: Address;
}> | Readonly<{
    field: "ringCreationAuthority";
    value: Address;
}> | Readonly<{
    field: "treeCreationPermissionless";
    value: boolean;
}> | Readonly<{
    field: "ringActivationPermissionless";
    value: boolean;
}> | Readonly<{
    field: "splInterfaceCreationPermissionless";
    value: boolean;
}> | Readonly<{
    field: "feeAuthority";
    value: Address;
}>;
export declare function updateProtocolConfigInstruction(input: Readonly<{
    authority: SignerAccount;
    update: ProtocolConfigUpdate;
}>): Promise<Instruction>;
export declare function pauseTreeInstruction(input: Readonly<{
    authority: SignerAccount;
    tree: Address;
    paused: boolean;
}>): Promise<Instruction>;
/**
 * Mirrors Rust `SetRingActivation::instruction`. Governance admits a ring, or
 * contains one it no longer trusts, and owns the authority-transact rail
 * after creation. The authority must be the config's ring creation
 * authority. This never touches the ring's own `paused` flag.
 *
 * Ring creation is permissionless and lands inert on a permissioned pool, so
 * this is the second of the two transactions that bring a ring up. The pool is
 * called directly, which is what keeps a governance signature out of the
 * candidate ring program's call chain.
 */
export declare function setRingActivationInstruction(input: Readonly<{
    authority: SignerAccount;
    ringConfig: Address;
    activated: boolean;
    ringAuthorityTransactIsEnabled: boolean;
}>): Promise<Instruction>;
/** Mirrors Rust `SetTreeFees::instruction`. The authority must be the config's fee authority. */
export declare function setTreeFeesInstruction(input: Readonly<{
    authority: SignerAccount;
    tree: Address;
    fees: TreeFeeSchedule;
}>): Promise<Instruction>;
/** Mirrors Rust `MergeTransact::instruction`: the nullifier PDAs follow the pool program. */
export declare function mergeTransactInstruction(input: Readonly<{
    inputTree: Address;
    outputTree: Address;
    payer: SignerAccount;
    userRecord: Address;
    cache?: CacheWriteAccounts;
    data: MergeTransactInstructionData;
}>): Promise<Instruction>;
export declare function createCacheInstruction(input: Readonly<{
    payer: SignerAccount;
    data: CreateCacheData;
}>): Promise<Instruction>;
export declare function closeCacheInstruction(input: Readonly<{
    cache: Address;
    rentRecipient: Address;
    writer?: SignerAccount;
}>): Instruction;
