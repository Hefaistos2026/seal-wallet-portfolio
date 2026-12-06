import type { Address, Bytes32 } from "../interface/types.js";
export declare const SOL_ASSET_ID = 1n;
export declare const SOL_MINT: Address<"11111111111111111111111111111111">;
/** A mint address and its compact asset id, bound by an asset registry. */
export declare class Mint {
    #private;
    readonly asset: Address;
    readonly assetId: bigint;
    private constructor();
    static fromRegistry(assets: AssetRegistry, asset: Address): Mint;
    /** Validate retained metadata at a public transaction boundary. */
    static checked(value: Mint, asset: Address): Mint;
}
export declare class AssetRegistry {
    #private;
    constructor(entries?: readonly (readonly [bigint, Address])[]);
    insert(assetId: bigint, mint: Address): void;
    /** Inserts when absent, `false` when the exact pair is present, a conflicting binding raises. */
    register(assetId: bigint, mint: Address): boolean;
    resolve(assetId: bigint): Address;
    assetId(mint: Address): bigint;
    addressForField(field: Bytes32): Address | undefined;
    entries(): readonly (readonly [bigint, Address])[];
    clone(): AssetRegistry;
}
export declare function addressForAssetField(registry: AssetRegistry, field: Bytes32): Address | undefined;
