export declare const HEADER_VERSION = "Spr-Tee";
export declare const HEADER_ENC = "Spr-Tee-Enc";
/** Carries the encrypted bytes of a GET, fetch refuses a GET body. */
export declare const HEADER_CIPHERTEXT = "Spr-Tee-Ciphertext";
export declare const VERSION = "v1";
export declare const RESPONSE_NONCE_SIZE = 12;
export type DecryptedResponse = Readonly<{
    status: number;
    body: Uint8Array;
}>;
/** One request encrypted to the attested key, and the only key that decrypts its answer. */
export type EncryptedRequest = Readonly<{
    enc: string;
    body: Uint8Array;
    decrypt(encrypted: Uint8Array): DecryptedResponse;
}>;
/**
 * Binds `method` and `requestUri` without its `api-key` pairs as AAD, so the
 * encrypted body decrypts only on the route it was sent to. `requestUri` is
 * the path below the prover URL and its query.
 */
export declare function encryptRequest(hpkePublicKey: Uint8Array, method: string, requestUri: string, plaintext: Uint8Array): Promise<EncryptedRequest>;
/**
 * The method, route and query minus every `api-key` parameter, so a proxy can
 * move the credential while the route and job stay bound. The route drops
 * trailing slashes and then the gateway prefix, in the order a gateway trims
 * and forwards; a client passes the path below its prover URL, so a proxy can
 * serve the prover under any path.
 */
export declare function requestAad(method: string, requestUri: string): string;
export declare function decryptResponse(key: Uint8Array, encrypted: Uint8Array): DecryptedResponse;
