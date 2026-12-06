import type { Bytes32 } from "../interface/types.js";
import { type UtxoReservation, type Wallet, type WalletUtxo } from "../transaction/wallet/state.js";
/** A built transaction dies with its blockhash on roughly the same clock. */
export declare const DEFAULT_RESERVATION_TTL_MS = 120000n;
/** @internal */
export declare function reservedUtxoKeys(wallet: Wallet): ReadonlySet<string>;
/** @internal */
export declare function reserveEntries(wallet: Wallet, entries: readonly WalletUtxo[], lifetime?: "lease" | "submission"): UtxoReservation;
/** @internal */
export declare function extendReservation(wallet: Wallet, id: string): void;
/** @internal */
export declare function unreserved(reserved: ReadonlySet<string>): (entry: Readonly<{
    outputContext: Readonly<{
        hash: Bytes32;
    }>;
}>) => boolean;
