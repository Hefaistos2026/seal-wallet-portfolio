/**
 * The URL of each service a client talks to.
 *
 * Each remote service uses a caller-supplied URL. A config that names no URL
 * at all means the local stack, where the
 * validator, photon, and the prover each listen on their own port.
 */
/** The ports a local validator stack listens on. */
export declare const LOCALNET_SOLANA_ENDPOINT = "http://127.0.0.1:8899";
export declare const LOCALNET_PHOTON_ENDPOINT = "http://127.0.0.1:8784";
export declare const LOCALNET_PROVER_ENDPOINT = "http://127.0.0.1:3001";
/** Where a Helius RPC host serves the indexer and the prover. */
export declare const SPR_GATEWAY_PATH = "/v1/spr";
/** The routing fields of `SprClientConfig`, which is what resolution reads. */
export interface ClientEndpointConfig {
    readonly solanaRpcUrl?: string | URL | undefined;
    readonly solanaRpcSubscriptionsUrl?: string | URL | undefined;
    readonly indexerUrl?: string | URL | undefined;
    readonly proverUrl?: string | URL | undefined;
}
/** Resolved service URLs and source fields used for Photon and prover errors. */
export interface ResolvedClientEndpoints {
    readonly solana: string | URL;
    readonly photon: string | URL;
    readonly photonField: string;
    readonly prover: string | URL;
    readonly proverField: string;
    readonly solanaRpcSubscriptions?: string | URL;
}
/**
 * Resolves a config into one URL per service.
 *
 * Each service takes the URL named for it, else `solanaRpcUrl`, else its local
 * default. A Helius RPC root lends the indexer and the prover its `/v1/spr`
 * namespace. Resolution lives here alone so the local defaults and the named URLs
 * cannot disagree about where a service ended up.
 */
export declare function resolveClientEndpoints(input: ClientEndpointConfig): ResolvedClientEndpoints;
