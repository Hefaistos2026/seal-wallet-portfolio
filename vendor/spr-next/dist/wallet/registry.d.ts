import type { BlockhashProvider, ChainReader } from "../client/ports.js";
import type { RpcAccount } from "../client/rpc.js";
import { type SignerAccount } from "../interface/instructions/index.js";
import { type MergeEncryptionScheme } from "../interface/state.js";
import { type Address, type Bytes32, type Bytes33, type Instruction, type RequestContext, type Transaction } from "../interface/types.js";
import { X25519PublicKey } from "../keypair/x25519.js";
import { ShieldedAddress, type ShieldedKeypair } from "../keypair/shielded.js";
type AccountReader = Pick<ChainReader, "getAccount">;
type ProgramAccountReader = Pick<ChainReader, "getProgramAccounts">;
export interface ResolvedAddress {
    readonly owner: Address;
    readonly address: ShieldedAddress;
    readonly viewTag: Bytes32;
}
export interface UserRecord {
    readonly owner: Address;
    readonly nullifierPublicKey: Bytes32;
    readonly viewingPublicKey: Bytes33;
    /** The scheme every default merge for this owner must encrypt its output with. */
    readonly mergeEncryption: MergeEncryptionScheme;
    readonly bump: number;
}
export declare function internalUserRecordAddress(owner: Address): Promise<Address>;
export declare function internalUserRecordPda(owner: Address): Promise<Readonly<{
    address: Address;
    bump: number;
}>>;
/** @internal */
export interface MergeRecord {
    readonly recordAddress: Address;
    readonly mergeEncryption: MergeEncryptionScheme;
    readonly nullifierPublicKey: Bytes32;
    readonly viewingPublicKey: Bytes33;
}
/**
 * One read of the record for the whole merge build: merging opt-in and the
 * committed identity are validated against the same snapshot.
 */
/** @internal */
export declare function internalMergeRecord(input: Readonly<{
    rpc: AccountReader;
    owner: Address;
}>, context?: RequestContext): Promise<MergeRecord>;
export declare function decodeUserRecordAccount(account: RpcAccount): UserRecord;
export declare function fetchUserRecord(input: Readonly<{
    rpc: AccountReader;
    owner: Address;
}>, context?: RequestContext): Promise<UserRecord | undefined>;
export declare function fetchUserRecordChecked(input: Readonly<{
    rpc: AccountReader;
    owner: Address;
}>, context?: RequestContext): Promise<UserRecord>;
export declare function isWalletRegistered(input: Readonly<{
    rpc: AccountReader;
    owner: Address;
}>, context?: RequestContext): Promise<boolean>;
/** The key format of `fetchViewingKeyOwners`, the compressed viewing key as hex. */
export declare function viewingKeyIndex(viewingPublicKey: Uint8Array | X25519PublicKey): string;
/**
 * Reads the whole registry in one call. Records this version cannot decode are
 * skipped.
 */
export declare function fetchViewingKeyOwners(input: Readonly<{
    rpc: ProgramAccountReader;
}>, context?: RequestContext): Promise<ReadonlyMap<string, Address>>;
export declare function resolvedAddressFromRecord(owner: Address, record: UserRecord): ResolvedAddress;
/** @internal A `ShieldedAddress` passes through, an owner address resolves or throws. */
export declare function resolveShieldedRecipient(input: Readonly<{
    rpc: AccountReader;
    recipient: Address | ShieldedAddress;
}>, notRegistered: (recipient: Address) => Error, context?: RequestContext): Promise<ShieldedAddress>;
export declare function resolveRegisteredAddress(input: Readonly<{
    rpc: AccountReader;
    owner: Address;
}>, context?: RequestContext): Promise<ResolvedAddress | undefined>;
/**
 * Rejects when the on-chain record under `owner` publishes keys other than
 * `keypair`'s. A shielded identity's nullifier key never rotates, so a
 * difference is an identity conflict rather than stale data.
 */
export declare function validateRegisteredKeypair(input: Readonly<{
    rpc: AccountReader;
    owner: Address;
    keypair: ShieldedKeypair;
}>, context?: RequestContext): Promise<void>;
/**
 * Confidential output view tag for a transfer recipient. A registered owner
 * uses the tag of its published signing key. An unregistered owner, who can
 * only be paid by a public withdrawal, uses the zero tag.
 */
export declare function recipientConfidentialViewTag(input: Readonly<{
    rpc: AccountReader;
    recipient: Address;
}>, context?: RequestContext): Promise<Bytes32>;
/**
 * Registers `address` under `owner`. Returns `undefined` when the record
 * already holds `address`, and rejects with `WALLET_USER_RECORD_KEYS_MISMATCH`
 * when it holds other keys: a registration never replaces them, because
 * payments to `owner` would then go to the new keys.
 * {@link buildKeyUpdateTransaction} replaces them on purpose.
 */
export declare function buildRegistrationTransaction(input: Readonly<{
    client: AccountReader & BlockhashProvider;
    owner: Address;
    address: ShieldedAddress;
    payer?: Address;
}>, context?: RequestContext): Promise<Transaction | undefined>;
/**
 * Replaces the viewing key in `owner`'s record with `address`'s. Payments to
 * `owner` then go to the new key, and notes the old key holds stay spendable
 * only with the old keys. The nullifier key never rotates, so an `address`
 * with another one rejects with `WALLET_USER_RECORD_NULLIFIER_KEY_MISMATCH`.
 * Returns `undefined` when the record already holds `address`, and rejects
 * with `WALLET_USER_REGISTRY_RECORD_NOT_FOUND` when there is no record.
 * `payer` pays only the transaction fee, since the record already exists.
 */
export declare function buildKeyUpdateTransaction(input: Readonly<{
    client: AccountReader & BlockhashProvider;
    owner: Address;
    address: ShieldedAddress;
    payer?: Address;
}>, context?: RequestContext): Promise<Transaction | undefined>;
/**
 * Selects the scheme every default merge for `owner` must use, or turns merging
 * off with `MergeEncryptionScheme.Disabled`. Only the owner signs.
 */
export declare function buildSetMergeEncryptionTransaction(input: Readonly<{
    client: BlockhashProvider;
    owner: Address;
    scheme: MergeEncryptionScheme;
}>, context?: RequestContext): Promise<Transaction>;
export declare function registerInstruction(input: Readonly<{
    owner: SignerAccount;
    payer?: SignerAccount;
    nullifierPublicKey: Bytes32;
    viewingPublicKey: Bytes33;
}>): Promise<Instruction>;
export declare function setMergeEncryptionInstruction(input: Readonly<{
    owner: SignerAccount;
    scheme: MergeEncryptionScheme;
}>): Promise<Instruction>;
export {};
