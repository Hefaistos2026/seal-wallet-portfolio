import type { IndexedProofInputs, IndexedProofResult } from "../ports.js";
import { type ExpectedProvingKey } from "../../interface/proving-keys.js";
import type { RequestContext } from "../../interface/types.js";
import { type ProvingKeySet } from "./key-set.js";
import { type ProverTee } from "./tee/session.js";
import type { AttestedProver } from "./tee/verify.js";
import type { MergeInputs, Proof, ProverInputs } from "./types.js";
type Route = "sync" | "queued" | "indexed";
/** Maps an indexed refusal body to the caller's error, `undefined` keeps the prover's own. */
export type ProverRefusal = (body: Readonly<Record<string, unknown>>) => Error | undefined;
export interface AsyncPollConfig {
    /**
     * Ceiling for the gap between status polls. Polling starts at 25ms and
     * doubles up to this, so a fast proof is noticed quickly and a slow one does
     * not generate a request per 25ms for its whole duration.
     */
    readonly pollIntervalCapMs: number;
    readonly maxWaitMs: number;
}
export interface ProverHealth {
    readonly status: string;
    readonly circuits: readonly string[];
}
/** A published serialization of a proving key. */
export interface ProvingKeyArtifact {
    readonly format: "gnark" | "zopro";
    /** SHA-256 of the exact downloaded bytes. */
    readonly sha256: string;
    readonly size: number;
    readonly url: string;
}
/** A key and its published downloads. */
export interface ProvingKeyCheck {
    readonly name: string;
    readonly artifacts: readonly ProvingKeyArtifact[];
}
/** A catalog whose gnark digests match the client's known verifying-key pins. */
export interface ProvingKeyReport {
    readonly keys: readonly ProvingKeyCheck[];
}
export declare class ProverClient {
    #private;
    constructor(input: Readonly<{
        url: URL | string;
        fetch?: typeof globalThis.fetch;
        asyncPoll?: AsyncPollConfig;
        /** See `SprClientConfig.allowInsecureHttp`. */
        allowInsecureHttp?: boolean;
        /**
         * Encrypts every call, health and key checks included, to a prover that
         * attests to the supplied policy. Required for every remote prover.
         */
        tee?: ProverTee;
        /**
         * Prove with this runtime key set instead of the SDK's pinned keys:
         * every proof must come from a key of the set, and the indexed route,
         * which proves against the prover's own keys, is refused.
         */
        provingKeys?: ProvingKeySet;
    }>);
    /** Attests the prover now against the `tee` policy. */
    attest(context?: RequestContext): Promise<AttestedProver>;
    prove(inputs: ProverInputs, context?: RequestContext): Promise<Proof>;
    proveMerge(inputs: MergeInputs, context?: RequestContext): Promise<Proof>;
    proveIndexed(request: IndexedProofInputs, context?: RequestContext): Promise<IndexedProofResult>;
    /** The circuits the server serves. */
    health(context?: RequestContext): Promise<ProverHealth>;
    /**
     * Compare the prover's proving keys (`GET /proving-keys`) with `pins`, by
     * default the proving-key sha256 each committed verifying key pins, so a
     * prover on another key set fails before the first proof instead of on-chain. A
     * differing gnark digest throws `CLIENT_PROVER_PROVING_KEYS_MISMATCH` naming
     * every such key. The returned catalog includes download URLs and artifact
     * checksums; a key absent from the manifest remains absent. Under
     * `provingKeys`, only the set's keys are checked, against its digests, and
     * `pins` is ignored: the set refuses every other circuit.
     */
    checkProvingKeys(context?: RequestContext, pins?: Readonly<Record<string, string>>): Promise<ProvingKeyReport>;
    /**
     * The prover's runtime key set, from `GET /proving-keys` over the encrypted
     * channel of an attested session. A public catalog cannot move a client to
     * new keys, so this requires `tee` even for a loopback prover and refuses a
     * plaintext answer. Only metadata is fetched; whoever proves downloads the
     * key files. Every refusal of the set is `CLIENT_PROVING_KEY_SET`.
     */
    fetchProvingKeySet(context?: RequestContext): Promise<ProvingKeySet>;
    send(body: string, route: Route, key: ExpectedProvingKey, context?: RequestContext, refusal?: ProverRefusal): Promise<unknown>;
}
/** The JSON body the prover accepts; every field a hex string but the slot counts. */
export type ProverRequestBody = Readonly<Record<string, unknown>>;
/**
 * The body `ProofService.prove` would post, with `null` in every nullifier
 * secret slot a `ProofAuthority` has yet to fill: what a remote key holder is
 * sent, to complete and forward to its prover. `ProverClient` itself refuses
 * a body with a slot still open.
 */
export declare function proverRequestBody(inputs: ProverInputs): ProverRequestBody;
/** The merge counterpart of `proverRequestBody`. */
export declare function mergeProverRequestBody(inputs: MergeInputs): ProverRequestBody;
export {};
