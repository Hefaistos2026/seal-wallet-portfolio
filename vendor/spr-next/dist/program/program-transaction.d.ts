import type { Address, Bytes32, OwnerTag } from "../interface/types.js";
import { ShieldedAddress, type ViewingKeyLike } from "../keypair/shielded.js";
import type { ViewingKey } from "../keypair/viewing-key.js";
import { AssetRegistry } from "../transaction/asset.js";
import { SppProofInputs, type ExternalData, type SettlementTransfer } from "../transaction/instructions/transact.js";
import { ProofInputUtxo, type ProofOutputUtxo, type TreeId } from "../transaction/utxo.js";
import type { WalletUtxo } from "../transaction/wallet/state.js";
/** @experimental */
export interface ProgramMint {
    readonly asset: string;
    readonly assetId: bigint;
}
/** @experimental */
export type ProgramDataRecord = Readonly<{
    kind: "ringData";
    bytes: Uint8Array;
}> | Readonly<{
    kind: "utxoData";
    bytes: Uint8Array;
}> | Readonly<{
    kind: "memo";
    bytes: Uint8Array;
}>;
/** @experimental */
export interface ProgramData {
    readonly records: ProgramDataRecord[];
}
/** @experimental */
export interface ProgramUtxo {
    readonly owner: Uint8Array;
    readonly asset: ProgramMint;
    readonly amount: bigint;
    readonly blinding: Uint8Array;
    readonly ringProgramId?: string;
    readonly data?: ProgramData;
}
/** @experimental */
export interface ProgramProofInputUtxo {
    readonly utxo: ProgramUtxo;
    readonly nullifierPubkey: Uint8Array;
    readonly utxoHash: Uint8Array;
    readonly nullifier: Uint8Array;
    readonly dataHash?: Uint8Array;
    readonly ringDataHash?: Uint8Array;
    readonly treeId: number;
    readonly leafIndex: bigint;
    readonly cacheSlot?: number;
    readonly address?: boolean;
    readonly compact?: boolean;
}
/** @experimental */
export interface ProgramProofOutputUtxo {
    readonly asset: ProgramMint;
    readonly amount: bigint;
    readonly blinding: Uint8Array;
    readonly ringProgramId?: string;
    readonly ringDataHash?: Uint8Array;
    readonly dataHash?: Uint8Array;
    readonly ownerAddress?: Uint8Array;
    readonly ownerTag?: Uint8Array;
    readonly data?: ProgramData;
    readonly cacheSlot?: number;
    readonly compact?: boolean;
}
/** @experimental */
export type ProgramOwnerTag = Readonly<{
    kind: "inline";
    value: Uint8Array;
}> | Readonly<{
    kind: "account";
    index: number;
}>;
/** @experimental */
export interface ProgramResolvedOwnerTag {
    readonly tag: ProgramOwnerTag;
    readonly resolved: Uint8Array;
}
/** @experimental */
export type ProgramSettlementTransfer = Readonly<{
    kind: "sol";
    isDeposit: boolean;
    amount: bigint;
    userSolAccount: string;
}> | Readonly<{
    kind: "spl";
    mint: string;
    isDeposit: boolean;
    amount: bigint;
    userSplToken: string;
}>;
/** @experimental */
export interface ProgramFinalizedTransaction {
    readonly inputUtxos: ProgramProofInputUtxo[];
    readonly outputUtxos: ProgramProofOutputUtxo[];
    readonly outputHashes: Uint8Array[];
    readonly ownerTags: ProgramResolvedOwnerTag[];
    readonly interfaceTransfers: ProgramSettlementTransfer[];
    readonly firstNullifier: Uint8Array;
    readonly blindingSeed: Uint8Array;
    readonly privateTxBlinding: Uint8Array;
    readonly paddingIndependentPrivateTxHash: Uint8Array;
    readonly outputTreeId: number;
    readonly payer: string;
    readonly sender: Uint8Array;
}
/** @experimental */
export interface ProgramWalletUtxo {
    readonly utxo: ProgramUtxo;
    readonly nullifierPubkey: Uint8Array;
    readonly utxoHash: Uint8Array;
    readonly nullifier: Uint8Array;
    readonly dataHash?: Uint8Array;
    readonly ringDataHash?: Uint8Array;
    readonly treeId: number;
    readonly leafIndex: bigint;
    readonly latestTreeId?: number;
    readonly slot?: bigint;
    readonly txSignature?: Uint8Array;
    readonly slotIndex?: number;
}
/** @experimental */
export interface DecodedProgramTransaction {
    readonly sender: ShieldedAddress;
    readonly payer: Address;
    readonly inputs: readonly ProofInputUtxo[];
    readonly outputs: readonly ProofOutputUtxo[];
    readonly outputHashes: readonly Bytes32[];
    readonly ownerTags: readonly OwnerTag[];
    readonly resolvedOwnerTags: readonly Bytes32[];
    readonly interfaceTransfers: readonly SettlementTransfer[];
    readonly firstNullifier: Bytes32;
    readonly outputTreeId: TreeId;
    readonly blindingSeed: Bytes32;
    readonly privateTxBlinding: Bytes32;
    readonly paddingIndependentPrivateTxHash: Bytes32;
    encrypt(tx: ViewingKey, options?: ProgramEncryptOptions): ExternalData;
    /** Derives the transaction viewing key, encrypts outputs, and returns SPP proof inputs. */
    encryptWithKeys(keys: ProgramTransactionKeys, options?: ProgramEncryptOptions): SppProofInputs;
}
/** @experimental */
export type ProgramEncryptOptions = Readonly<{
    expiryUnixTs?: bigint;
}>;
/**
 * The validated prover inputs of a generated circuit.
 *
 * @experimental
 */
export type ProgramProofInputs = Readonly<Record<string, string>>;
/**
 * Validated prover inputs and their typed SPP transaction.
 *
 * @experimental
 */
export interface ProgramTransaction {
    readonly proofInputs: ProgramProofInputs;
    readonly publicHash: Bytes32;
    readonly transaction: DecodedProgramTransaction;
}
/** @experimental */
export type ProgramTransactionKeys = Pick<ViewingKeyLike, "publicKey" | "transactionViewingKey">;
/**
 * Binds a generated `<name>Transaction` function to a snapshot of the trusted
 * registry. Input types are inferred from the generated function; each call
 * validates its wasm result and returns an SDK transaction ready for encryption.
 * Bind again after registering additional assets.
 *
 * @experimental
 */
export declare function bindProgramTransaction<Input>(build: (inputs: Input, sender: Uint8Array, payer: string) => unknown, config: Readonly<{
    assets: AssetRegistry;
}>): (inputs: Input, sender: Uint8Array, payer: string) => Promise<ProgramTransaction>;
/** @experimental */
export declare function decodeProgramTransaction(value: unknown, assets: AssetRegistry): Promise<DecodedProgramTransaction>;
/** @experimental */
export declare function toProgramWalletUtxo(utxo: WalletUtxo, input: Readonly<{
    nullifierPublicKey: Bytes32;
    treeId: TreeId;
    assets: AssetRegistry;
}>): ProgramWalletUtxo;
