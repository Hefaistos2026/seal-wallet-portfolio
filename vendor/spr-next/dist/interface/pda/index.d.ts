import { type Address, type ProgramDerivedAddress } from "@solana/kit";
/**
 * Named for Rust's `pda::nullifier_pda`: the account the pool creates for a
 * spent nullifier, seeded by the input tree and the nullifier itself.
 */
export declare function nullifierPda(tree: Address, nullifier: Uint8Array): Promise<ProgramDerivedAddress>;
export declare function nullifierPdaAddress(tree: Address, nullifier: Uint8Array): Promise<Address>;
export declare function cachePda(rentSponsor: Address, nonce: bigint): Promise<ProgramDerivedAddress>;
export declare function cacheAddress(rentSponsor: Address, nonce: bigint): Promise<Address>;
/**
 * Named for Rust's `pda::tree_with_bump`: the pool creates every tree at
 * `["tree", tree_id as u16 LE]`, so tree 0 is the default tree.
 */
export declare function treeWithBump(treeId: number): ProgramDerivedAddress;
export declare function treeAddress(treeId: number): Address;
export declare function ringAuthAddress(ringProgramId: Address): Promise<Address>;
export declare function protocolConfigAddress(): Promise<Address>;
export declare function solInterfaceAddress(): Address;
export declare function shieldedPoolCpiAuthorityAddress(): Address;
export declare function splAssetCounterAddress(): Promise<Address>;
export declare function splAssetRegistryAddress(mint: Address): Promise<Address>;
/**
 * Named for Rust's `pda::spl_interface_with_bump`. The seed stays
 * `spl_asset_vault`, which is the seed Rust pins too.
 */
export declare function splInterfaceWithBump(mint: Address): Promise<ProgramDerivedAddress>;
export declare function splAssetVaultAddress(mint: Address): Promise<Address>;
export declare function associatedTokenAddress(owner: Address, mint: Address, tokenProgram?: Address | null): Promise<Address>;
