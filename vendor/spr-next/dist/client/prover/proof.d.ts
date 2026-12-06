import type { ExpectedProvingKey } from "../../interface/proving-keys.js";
import type { Bytes64, Bytes128 } from "../../interface/types.js";
import type { CompressedProof, Proof } from "./types.js";
export declare function compressProof(proof: Proof): CompressedProof;
export declare function compressedProof(input: Readonly<{
    a: Uint8Array;
    b: Uint8Array;
    c: Uint8Array;
    commitment?: Uint8Array;
    commitmentPok?: Uint8Array;
}>): CompressedProof;
export declare function parseProof(value: unknown): Proof;
/**
 * `parseProof`, after checking the proving key the prover reports it used
 * against `key`, in the order Rust `proof_from_value` checks: a null proof is
 * the server's, then the reported key, then the proof bytes. A missing or
 * foreign key fails closed, before any transaction is built.
 */
export declare function parseCheckedProof(value: unknown, key: ExpectedProvingKey): Proof;
export declare function compressG2(point: Bytes128): Bytes64;
