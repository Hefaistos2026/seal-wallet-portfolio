import type { Bytes32 } from "./types.js";
export declare function bytesToBigInt(bytes: Uint8Array): bigint;
export declare function bytesKey(value: Uint8Array): string;
export declare function concatBytes(...parts: readonly Uint8Array[]): Uint8Array;
export declare function equalBytes(left: Uint8Array, right: Uint8Array): boolean;
export declare function isZero(bytes: Uint8Array): boolean;
export declare function rightAlign(bytes: Uint8Array): Bytes32;
