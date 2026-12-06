import type { PaginationToken } from "./types.js";
/** Internal codec. Public callers carry the returned string unchanged. */
export declare function paginationTokenPosition(value: unknown): {
    readonly slot: bigint;
    readonly signature: Uint8Array;
};
export declare function checkedPaginationToken(value: unknown): PaginationToken;
/** Slot first, then raw signature bytes, the order Photon pages in. */
export declare function comparePaginationTokens(left: PaginationToken, right: PaginationToken): number;
/** The token naming one transaction's position. */
export declare function transactionPosition(slot: bigint, signature: string): PaginationToken;
