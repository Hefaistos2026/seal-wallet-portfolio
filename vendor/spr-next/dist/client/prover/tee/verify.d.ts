import { type PlatformTable, type TeePlatform, type TeePolicy } from "./registry.js";
/** Attestation verified for one session nonce. */
export type AttestedProver = Readonly<{
    platform: TeePlatform;
    hpkePublicKey: Uint8Array;
    /** The dstack compose hash, or the Nitro PCR0. */
    imageId: Uint8Array;
    /** Set by `dstack-tdx` only. */
    tcbStatus?: string;
    gpuVerified: boolean;
}>;
/** Binds the session nonce, the encryption key and the NRAS digest into the evidence, zeros without a GPU. */
export declare function reportData(nonce: Uint8Array, hpkePublicKey: Uint8Array, gpuToken: Uint8Array | undefined): Uint8Array;
/**
 * Accepts the attestation only if its platform's evidence matches `policy` at
 * `nowSecs` and binds `nonce`, the HPKE key and the GPU verdict.
 */
export declare function verifyAttestation(json: unknown, policy: TeePolicy, nonce: Uint8Array, nowSecs: number, platforms?: PlatformTable): AttestedProver;
