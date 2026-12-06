import type { HistoryFilters, PaginationToken, SlotFilter } from "./types.js";
export declare const SLOT_BOUNDS: readonly ["gt", "gte", "lt", "lte"];
/**
 * Copies caller filters with exact keys and bounds a JSON number carries
 * exactly. `undefined` when no bound is set, so an empty filter is never sent.
 */
export declare function checkedHistoryFilters(value: unknown, invalid: (field: string) => Error): HistoryFilters | undefined;
/** The controls of a history read that its answer must honour. */
export interface PageRequest {
    readonly paginationToken?: PaginationToken;
    readonly limit?: bigint;
    readonly filters?: HistoryFilters;
    readonly minContextSlot?: bigint;
}
interface ValidatedPage {
    readonly context: {
        readonly slot: bigint;
    };
    readonly data: readonly {
        readonly slot: bigint;
        readonly signature: string;
    }[];
    readonly paginationToken: PaginationToken | null;
}
/**
 * The last slot below the filter's range. An answer from a snapshot short of
 * it would hand back a checkpoint behind the one the caller resumed from.
 */
export declare function slotFilterFloor(filter: SlotFilter | undefined): bigint | undefined;
export declare function slotInFilter(slot: bigint, filter: SlotFilter | undefined): boolean;
/** The slot the answering snapshot must have reached: freshness, the token and the filter floor. */
export declare function requiredContextSlot(request: PageRequest): bigint | undefined;
/** `null` ends the history; a token must move past the one the page was requested with. */
export declare function nextPageToken(page: {
    readonly paginationToken: PaginationToken | null;
}, previous?: PaginationToken, invalid?: () => Error): PaginationToken | null;
/**
 * Correlates a decoded page with its request before callers act on it. A page
 * stops at its last transaction, so a token names it and never ends an empty page.
 */
export declare function validatePage(page: ValidatedPage, request?: PageRequest): void;
export {};
