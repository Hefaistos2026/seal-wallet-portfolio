import type { Address, Bytes32, CacheAccess, CacheWrite } from "./types.js";
export declare const MAX_CACHE_WRITES = 16;
export declare const CACHE_WRITE_NONE: CacheWrite;
export declare const NO_CACHE_WRITES: readonly CacheWrite[];
export type CachedInputFields = readonly [Bytes32, Bytes32];
export declare function emptyCachedInputFields(inputCount: number): CachedInputFields;
export declare function cachedInputFields(readBitmap: bigint, treeId: number, slots: readonly Uint8Array[], inputCount: number): CachedInputFields;
export declare function bindCacheWrite(externalDataHash: Uint8Array, destination?: Readonly<{
    cache: Address;
    writeSlots: readonly CacheWrite[];
}>): Bytes32;
export declare function cacheWrites(writeSlots: readonly CacheWrite[]): readonly CacheWrite[];
export declare function writesCache(access: CacheAccess): boolean;
export declare function validCacheWrites(writeSlots: readonly CacheWrite[], outputCount: number): boolean;
export declare function validCacheAccess(access: CacheAccess, inputCount: number, outputCount: number): boolean;
