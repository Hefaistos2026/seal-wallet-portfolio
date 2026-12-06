import type { ChainReader } from "../client/ports.js";
import type { Address, RequestContext } from "../interface/types.js";
export interface AssetMetadata {
    readonly mint: Address;
    readonly decimals: number;
}
export declare function fetchAssetMetadata(client: Pick<ChainReader, "getAccount">, mint: Address, context?: RequestContext): Promise<AssetMetadata>;
export declare class AssetMetadataCache {
    #private;
    constructor(client: Pick<ChainReader, "getAccount">);
    get(mint: Address, context?: RequestContext): Promise<AssetMetadata>;
    clear(mint?: Address): void;
}
