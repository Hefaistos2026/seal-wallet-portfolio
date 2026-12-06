import type { Bytes32 } from "../../interface/types.js";
import { ViewingKey } from "../../keypair/viewing-key.js";
/** Validates owned derivation buffers without making additional secret copies. */
export declare function deriveAnswers(value: unknown, count: number, invalid: () => Error): readonly Bytes32[];
export declare function transactionKeyAnswers(value: unknown, count: number, invalid: () => Error): readonly ViewingKey[];
/** Malformed entries must not prevent destruction of the valid keys beside them. */
export declare function destroyTransactionKeys(value: unknown): void;
/** Wipe every returned byte buffer, including valid entries beside a malformed one. */
export declare function wipeByteAnswers(value: unknown): void;
