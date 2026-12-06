import type { CacheAccount, ProtocolConfigAccount, SplAssetCounterAccount, SplAssetRegistryAccount, RingConfigAccount } from "./types.js";
export declare function decodeProtocolConfig(data: Uint8Array): ProtocolConfigAccount;
export declare function decodeSplAssetCounter(data: Uint8Array): SplAssetCounterAccount;
export declare function decodeSplAssetRegistry(data: Uint8Array): SplAssetRegistryAccount;
export declare function decodeRingConfig(data: Uint8Array): RingConfigAccount;
export declare function decodeCache(data: Uint8Array): CacheAccount;
