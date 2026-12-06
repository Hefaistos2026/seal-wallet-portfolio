import type { TeePolicy } from "./registry.js";
/** Where a network's signed policy lives and who signs its releases. */
export type SignedTeePolicyConfig = Readonly<{
    /** HTTPS, or HTTP on a loopback host. */
    url: string | URL;
    network: string;
    /** Lowercase hex Ed25519 keys of the release signers. */
    publicKeys: readonly string[];
    /** How many distinct release signers a release needs. */
    threshold: number;
}>;
type Keys = Readonly<{
    keys: readonly string[];
    threshold: number;
}>;
type Signers = Readonly<{
    network: string;
} & Keys>;
/** A network whose signed policy the SDK pins. */
export type TeeNetwork = "mainnet" | "devnet";
/**
 * Each network's policy URL and release signers. `test/prover-tee-signed.test.ts`
 * pins it to the Rust client's `src/prover/tee/signers.json`.
 */
export declare const NETWORKS: Readonly<Record<TeeNetwork, Omit<SignedTeePolicyConfig, "network">>>;
type Current = Readonly<{
    policy: TeePolicy;
    version: number;
    /** Hex of the release payload. */
    payload: string;
    issuedAt: number;
    /** The earlier of the release and freshness expiries. */
    expiresAt: number;
    checkedAt: number;
}>;
/**
 * A policy published at `url` as one file: a release that enough of the pinned
 * release keys sign, kept in force by a freshness part that the freshness keys
 * the release names sign. It is downloaded again once it is `max_age_secs` old, when the client
 * also attests again, and never used past either expiry.
 */
export declare class SignedTeePolicy {
    #private;
    constructor(config: SignedTeePolicyConfig);
    /** The signed policy the SDK pins for `network`. */
    static forNetwork(network: TeeNetwork): SignedTeePolicy;
    /** The policy in force, downloading the file again with `fetch` once `max_age_secs` old. */
    current(fetch?: typeof globalThis.fetch): Promise<TeePolicy>;
    /** Downloads again at the next call: a prover that lost its key has likely changed release. */
    invalidate(): void;
}
/** Checks a downloaded file against its signers at `nowSecs`. */
export declare function verifySignedTeePolicy(file: unknown, signers: Signers, nowSecs: number): Omit<Current, "checkedAt">;
export {};
