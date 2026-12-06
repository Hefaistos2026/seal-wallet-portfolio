/**
 * The URL of each service a client talks to.
 *
 * Each remote service uses a caller-supplied URL. A config that names no URL
 * at all means the local stack, where the
 * validator, photon, and the prover each listen on their own port.
 */
/** The ports a local validator stack listens on. */
export const LOCALNET_SOLANA_ENDPOINT = "http://127.0.0.1:8899";
export const LOCALNET_PHOTON_ENDPOINT = "http://127.0.0.1:8784";
// 127.0.0.1 rather than localhost: on a dual-stack host localhost can resolve to
// ::1 and miss a validator listening on IPv4.
export const LOCALNET_PROVER_ENDPOINT = "http://127.0.0.1:3001";
/** Where a Helius RPC host serves the indexer and the prover. */
export const SPR_GATEWAY_PATH = "/v1/spr";
const HELIUS_RPC_HOST = /(^|\.)helius-rpc\.com$/u;
/** A Helius RPC root URL as its zolana namespace, query kept; any other URL unchanged. */
function sprServiceUrl(rpc) {
    let url;
    try {
        url = new URL(rpc);
    }
    catch {
        return rpc;
    }
    if (!HELIUS_RPC_HOST.test(url.hostname) || url.pathname.replace(/\/+$/u, "") !== "")
        return rpc;
    url.pathname = SPR_GATEWAY_PATH;
    return url;
}
/**
 * Resolves a config into one URL per service.
 *
 * Each service takes the URL named for it, else `solanaRpcUrl`, else its local
 * default. A Helius RPC root lends the indexer and the prover its `/v1/spr`
 * namespace. Resolution lives here alone so the local defaults and the named URLs
 * cannot disagree about where a service ended up.
 */
export function resolveClientEndpoints(input) {
    const solana = input.solanaRpcUrl ?? LOCALNET_SOLANA_ENDPOINT;
    const resolve = (named, namedField, localDefault) => {
        if (named !== undefined) {
            return { url: named, field: namedField };
        }
        // Without an RPC URL to inherit, the local port is the only sensible answer.
        if (input.solanaRpcUrl !== undefined) {
            return { url: sprServiceUrl(input.solanaRpcUrl), field: "solanaRpcUrl" };
        }
        return { url: localDefault, field: namedField };
    };
    const photon = resolve(input.indexerUrl, "indexerUrl", LOCALNET_PHOTON_ENDPOINT);
    const prover = resolve(input.proverUrl, "proverUrl", LOCALNET_PROVER_ENDPOINT);
    const subscriptions = input.solanaRpcSubscriptionsUrl;
    return Object.freeze({
        solana,
        photon: photon.url,
        photonField: photon.field,
        prover: prover.url,
        proverField: prover.field,
        ...(subscriptions === undefined ? {} : { solanaRpcSubscriptions: subscriptions }),
    });
}
