import type { Bytes32 } from "../interface/types.js";
import type { UtxoReservation, Wallet, WalletUtxo } from "../transaction/wallet/state.js";
/** @internal Named-input conflicts surface as `WALLET_NOTE_RESERVED`. */
export declare function reserveWalletEntries(wallet: Wallet, entries: readonly WalletUtxo[]): UtxoReservation;
export declare function copy32(value: Uint8Array, field: string): Bytes32;
/** Standard base64 of `bytes`, sized for sealed snapshots that run to megabytes. */
export declare function base64Text(bytes: Uint8Array): string;
export declare function base64Bytes(value: string): Uint8Array<ArrayBuffer>;
