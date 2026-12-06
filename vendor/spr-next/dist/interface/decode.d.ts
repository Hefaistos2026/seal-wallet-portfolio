import type { Address, Signature } from "./types.js";
/** Exact positional batch decoding; sparse arrays must not hide missing answers. */
export declare function decodeBatch<T>(value: unknown, count: number, decode: (entry: unknown) => T | undefined, invalid: () => Error): readonly T[];
/** Decoders over `unknown` wire values, every failure throws the boundary's own error. */
export interface WireDecoder {
    record(value: unknown, path: string): Record<string, unknown>;
    list(value: unknown, path: string): readonly unknown[];
    string(value: unknown, path: string): string;
    boolean(value: unknown, path: string): boolean;
    address(value: unknown, path: string): Address;
    signature(value: unknown, path: string): Signature;
    /** Safe integer number or a decimal string, any sign. */
    signedInteger(value: unknown, path: string): bigint;
    /** `signedInteger`, rejected below zero. */
    integer(value: unknown, path: string): bigint;
    /** Canonical base64, a string that does not round-trip is rejected. */
    base64(value: unknown, path: string): Uint8Array;
    /** Canonical base58, a string that does not round-trip is rejected. */
    base58(value: unknown, path: string): Uint8Array;
    /** `base64` pinned to an exact byte length. */
    fixedBytes(value: unknown, length: number, path: string): Uint8Array;
}
export declare function wireDecoder(invalid: (path: string) => Error): WireDecoder;
