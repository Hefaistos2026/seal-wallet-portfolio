import type { Address, Bytes16, Bytes31, Bytes32, Bytes33, Bytes64, Bytes128, RequestContext, Signature } from "../interface/types.js";
import type { IndexedProofAuthority, TreeContext } from "./ports.js";
import { type ComposedSignal } from "../services/signal.js";
import { ClientError } from "./error.js";
/** The client's own tree id keeps its configured address, any other id is the pool's tree PDA. */
export declare function inputTreeAddress(client: TreeContext, treeId: number): Address;
export declare const BN254_MODULUS = 21888242871839275222246405745257275088548364400416034343698204186575808495617n;
/**
 * Service URLs must be https, or http to loopback.
 *
 * This is stricter than a general "prefer TLS" default because of what these
 * two endpoints carry. The indexer's response says which UTXOs an identity
 * owns, and the prover's request carries the witness. In plaintext both are
 * readable by anyone on the path, which is the whole privacy property of a
 * shielded protocol, not a hardening nicety. A tamperer can also feed altered
 * merkle proofs or root indices and steer the client into proving against
 * state it did not choose.
 *
 * `allowInsecureHttp` exists for deployments where the transport is already
 * private -- an indexer inside your own VPC, a service mesh terminating TLS
 * elsewhere. It is opt-in so that choice is deliberate and greppable rather
 * than the silent default.
 */
export declare function checkedServiceUrl(value: string | URL, field: string, allowInsecureHttp?: boolean): URL;
export declare function checkedBytes<Length extends 16 | 31 | 32 | 33 | 64 | 128>(value: unknown, length: Length, field: string): Length extends 16 ? Bytes16 : Length extends 31 ? Bytes31 : Length extends 32 ? Bytes32 : Length extends 33 ? Bytes33 : Length extends 64 ? Bytes64 : Bytes128;
export declare function bigintToBytes(value: bigint, name: string, length?: number): Uint8Array;
export declare function field(value: bigint, name: string): bigint;
export declare function bytesField(bytes: Uint8Array, name: string): bigint;
export declare function poseidon(inputs: readonly bigint[]): bigint;
export declare function hashChain(values: readonly bigint[]): bigint;
/**
 * Folds three elements per Poseidon call. The fold carries no length tag, so it
 * is injective only over the fixed-length public-input chains of one circuit.
 */
export declare function hashChain4(values: readonly bigint[]): bigint;
/**
 * The packed `input_flags` public input: bit 0 carries the dummy-input policy
 * and input `i`'s three-bit tree index sits at bits `1 + 3 * i` through
 * `3 + 3 * i`, for a total width of `1 + 3 * inputs` bits. The circuit decodes
 * that fixed width and asserts every input's private tree slot equals the index
 * published here, which is what binds the tree a proof opened against to the
 * tree the program queues that input's nullifier into. Mirrors Rust
 * `pack_input_flags`.
 */
export declare function inputFlags(allowDummyInputs: boolean, treeIndexes: readonly number[]): bigint;
export declare function rightHashChain(values: readonly bigint[]): bigint;
/**
 * Folds three elements per Poseidon call from the right: the chain starts at
 * the last element and every group of up to three preceding elements, in
 * order, folds as `Poseidon(g0, g1, g2, h)`. The short group is the leftmost
 * one and its elements stay left-aligned, so an all-zero suffix folds to a
 * value that depends on its length alone and SPP can seed the fold from that
 * constant. Mirrors Rust `create_right_hash_chain_4_from_slice`; the
 * cached-commitment chain uses it.
 */
export declare function rightHashChain4(values: readonly bigint[]): bigint;
export declare function hashBytesBigInt(bytes: Uint8Array): bigint;
export declare function addressBytes(value: Address): Bytes32;
export declare function signatureBytes(value: Signature): Bytes64;
export declare function decodeBase64(value: unknown, fieldName: string): Uint8Array;
export type { ComposedSignal };
export declare function composeSignal(context: RequestContext | undefined, method: string): ComposedSignal;
/**
 * Settles with `promise`, or rejects with `aborted()` once `signal` aborts, even
 * when the work behind `promise`, such as an injected fetch, ignores the signal.
 */
export declare function untilAborted<T>(promise: Promise<T>, signal: ComposedSignal, aborted: () => unknown): Promise<T>;
export declare function requestError(method: string, signal: ComposedSignal): ClientError;
export declare function sleep(delayMs: bigint, context?: RequestContext): Promise<void>;
/** Whether `candidate` answers indexed requests, callers name the error. */
export declare function hasIndexedMethod(candidate: unknown): candidate is IndexedProofAuthority;
/** Whether `candidate` carries the two proving methods; callers name the error. */
export declare function hasProofMethods(candidate: unknown): boolean;
