import { type ComposedSignal } from "../../internal.js";
import { type EncryptedRequest } from "./encryption.js";
import type { TeePolicy } from "./registry.js";
import { SignedTeePolicy } from "./signed.js";
import { type AttestedProver } from "./verify.js";
/** A fixed policy, or one downloaded from its signers. */
export type ProverTee = TeePolicy | SignedTeePolicy;
/** One prover HTTP call before it is sent. */
export type ProverCall = Readonly<{
    fetch: typeof globalThis.fetch;
    attestationUrl: URL;
    url: URL;
    /** `url`'s path below the prover URL, what an encrypted call binds. */
    route: string;
    method: "GET" | "POST";
    headers: Readonly<Record<string, string>>;
    body?: string;
    signal: ComposedSignal;
    maxResponseBytes: number;
}>;
/** Attestation state one prover client shares across its calls. */
export declare class TeeSession {
    #private;
    constructor(policy: ProverTee);
    /** Attests the prover now against the policy and caches its key. */
    attest(fetch: typeof globalThis.fetch, attestationUrl: URL, signal: ComposedSignal): Promise<AttestedProver>;
    /** Resends once to a fresh attestation when the prover holds another key, having read nothing. */
    send(call: ProverCall): Promise<Response | undefined>;
}
/** A GET carries its encrypted bytes in a header, fetch refuses a GET body. */
export declare function encryptedInit(call: ProverCall, encrypted: EncryptedRequest): RequestInit;
/** Undefined when fetch rejects. */
export declare function sendCall(session: TeeSession | undefined, call: ProverCall): Promise<Response | undefined>;
