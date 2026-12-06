import { equalBytes } from "@noble/curves/utils.js";
import { bytesToHex, randomBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { TransportFailure, readBoundedBody, readBoundedJson, setUrlQuery, } from "../../../services/transport.js";
import { ClientError } from "../../error.js";
import { composeSignal, requestError, sleep, untilAborted, } from "../../internal.js";
import { ATTESTATION_TIMEOUT_MS, MAX_ATTEMPTS, RETRY_DELAY_MS, attestationRetryDelayMs, } from "../retry.js";
import { HEADER_ENC, HEADER_CIPHERTEXT, HEADER_VERSION, RESPONSE_NONCE_SIZE, VERSION, encryptRequest, } from "./encryption.js";
import { checkedTeePolicy } from "./policy.js";
import { SignedTeePolicy } from "./signed.js";
import { verifyAttestation } from "./verify.js";
const NONCE_SIZE = 32;
const MAX_ATTESTATION_BYTES = 1024 * 1024;
const GCM_TAG_SIZE = 16;
const STATUS_SIZE = 2;
const MAX_ERROR_BYTES = 4096;
/** The prover no longer holds the key the request was encrypted to. */
const KEY_LOST = "tee_decryption_failed";
/** Attestation state one prover client shares across its calls. */
export class TeeSession {
    #policy;
    // An attestation counts only under the policy that accepted it.
    #attested;
    // One attestation at a time, the server answers only a few quotes at once.
    #flight;
    constructor(policy) {
        this.#policy = policy instanceof SignedTeePolicy ? policy : checkedTeePolicy(policy);
    }
    #current(fetch, signal) {
        const policy = this.#policy;
        if (!(policy instanceof SignedTeePolicy))
            return Promise.resolve(policy);
        return untilAborted(policy.current(fetch), signal, () => requestError("attest", signal));
    }
    /** Attests the prover now against the policy and caches its key. */
    async attest(fetch, attestationUrl, signal) {
        // A signed policy that cannot be had refuses before the prover hears anything.
        if (this.#policy instanceof SignedTeePolicy)
            await this.#current(fetch, signal);
        for (;;) {
            const flight = this.#flight ?? this.#launch(fetch, attestationUrl, signal);
            try {
                return copyAttestedProver(await untilAborted(flight.prover, signal, () => requestError("attest", signal)));
            }
            catch (error) {
                // A flight its own caller cancelled restarts under this caller's signal.
                const cancelledByOther = flight.signal !== signal && flight.signal.signal.aborted && !signal.signal.aborted;
                if (!cancelledByOther)
                    throw error;
            }
        }
    }
    #launch(fetch, attestationUrl, signal) {
        const flight = {
            prover: this.#attestWithRetries(fetch, attestationUrl, signal),
            signal,
        };
        this.#flight = flight;
        const land = () => {
            if (this.#flight === flight)
                this.#flight = undefined;
        };
        void flight.prover.then(land, land);
        return flight;
    }
    /** Retries a transport failure and a busy or unavailable answer, each try with a fresh nonce. */
    async #attestWithRetries(fetch, attestationUrl, signal) {
        let delay;
        for (let attempt = 1;; attempt++) {
            if (delay !== undefined) {
                try {
                    await sleep(delay, { signal: signal.signal });
                }
                catch (error) {
                    if (signal.signal.aborted)
                        throw requestError("attest", signal);
                    throw error;
                }
            }
            const nonce = randomBytes(NONCE_SIZE);
            const url = new URL(attestationUrl);
            setUrlQuery(url, "nonce", bytesToHex(nonce));
            const request = composeSignal({ signal: signal.signal, timeoutMs: ATTESTATION_TIMEOUT_MS }, "attest");
            try {
                let response;
                try {
                    // The attempt's deadline holds even for a fetch that ignores its signal.
                    response = await untilAborted(fetch(url, { redirect: "error", signal: request.signal }), request, () => requestError("attest", request));
                }
                catch {
                    if (signal.signal.aborted)
                        throw requestError("attest", signal);
                    if (attempt >= MAX_ATTEMPTS) {
                        throw request.timedOut() ? requestError("attest", request) : refused("unavailable");
                    }
                    delay = RETRY_DELAY_MS;
                    continue;
                }
                if (!response.ok) {
                    delay =
                        attempt < MAX_ATTEMPTS
                            ? attestationRetryDelayMs(response.status, response.headers.get("retry-after"), Date.now())
                            : undefined;
                    await response.body?.cancel();
                    if (delay === undefined)
                        throw refused("unavailable");
                    continue;
                }
                return await untilAborted(this.#accept(fetch, response, nonce, signal), request, () => requestError("attest", request));
            }
            finally {
                request.cleanup();
            }
        }
    }
    async #accept(fetch, response, nonce, signal) {
        let attestation;
        try {
            attestation = await readBoundedJson(response, MAX_ATTESTATION_BYTES);
        }
        catch (error) {
            if (!(error instanceof TransportFailure))
                throw error;
            throw refused("malformed_attestation");
        }
        const policy = await this.#current(fetch, signal);
        const prover = verifyAttestation(attestation, policy, nonce, Math.floor(Date.now() / 1000));
        this.#attested = Object.freeze({ key: prover.hpkePublicKey.slice(), at: Date.now(), policy });
        return prover;
    }
    /** Resends once to a fresh attestation when the prover holds another key, having read nothing. */
    async send(call) {
        for (let resent = false;; resent = true) {
            const key = await this.#key(call);
            const prepared = await this.#encrypt(call, key);
            const response = await fetched(call, prepared.init);
            if (response === undefined)
                return undefined;
            if (resent)
                return prepared.finish(response);
            const answer = await keyLost(response);
            if (answer !== "lost")
                return prepared.finish(answer);
            if (this.#attested !== undefined && equalBytes(this.#attested.key, key)) {
                this.#attested = undefined;
            }
            // The gateway may have switched releases; the signed policy may already approve the new one.
            if (this.#policy instanceof SignedTeePolicy)
                this.#policy.invalidate();
        }
    }
    async #key(call) {
        const policy = await this.#current(call.fetch, call.signal);
        const cached = this.#attested;
        if (cached !== undefined &&
            cached.policy === policy &&
            Date.now() - cached.at < policy.maxAgeSecs * 1000) {
            return cached.key;
        }
        return (await this.attest(call.fetch, call.attestationUrl, call.signal)).hpkePublicKey;
    }
    async #encrypt(call, key) {
        const plaintext = utf8ToBytes(call.body ?? "");
        let encrypted;
        try {
            encrypted = await encryptRequest(key, call.method, `${call.route}${call.url.search}`, plaintext);
        }
        finally {
            plaintext.fill(0);
        }
        const finish = async (response) => {
            // An unencrypted failure passes through so shedding and retries still
            // work, but an unencrypted success is never trusted.
            if (response.headers.get(HEADER_VERSION) !== VERSION) {
                if (!response.ok)
                    return response;
                await response.body?.cancel();
                throw encryptionError("unencrypted");
            }
            let bytes;
            try {
                bytes = await readBoundedBody(response, call.maxResponseBytes + RESPONSE_NONCE_SIZE + STATUS_SIZE + GCM_TAG_SIZE);
            }
            catch (error) {
                if (!(error instanceof TransportFailure))
                    throw error;
                if (error.kind === "responseTooLarge")
                    throw new ClientError("CLIENT_PROVER_RESPONSE_TOO_LARGE");
                throw encryptionError("response");
            }
            const decrypted = encrypted.decrypt(bytes);
            if (decrypted.status < 200 || decrypted.status > 599)
                throw encryptionError("status");
            const headers = new Headers(response.headers);
            headers.delete(HEADER_VERSION);
            headers.delete("content-length");
            headers.set("content-type", "application/json");
            const nullBody = decrypted.status === 204 || decrypted.status === 205 || decrypted.status === 304;
            return new Response(nullBody ? null : decrypted.body.slice(), {
                status: decrypted.status,
                headers,
            });
        };
        return Object.freeze({
            init: encryptedInit(call, encrypted),
            finish,
        });
    }
}
function copyAttestedProver(prover) {
    return Object.freeze({
        ...prover,
        hpkePublicKey: prover.hpkePublicKey.slice(),
        imageId: prover.imageId.slice(),
    });
}
/** A GET carries its encrypted bytes in a header, fetch refuses a GET body. */
export function encryptedInit(call, encrypted) {
    const headers = { ...call.headers, [HEADER_VERSION]: VERSION, [HEADER_ENC]: encrypted.enc };
    if (call.method === "GET") {
        return {
            method: call.method,
            headers: { ...headers, [HEADER_CIPHERTEXT]: bytesToHex(encrypted.body) },
            redirect: "error",
            signal: call.signal.signal,
        };
    }
    return {
        method: call.method,
        headers: { ...headers, "content-type": "application/octet-stream" },
        body: encrypted.body.slice(),
        redirect: "error",
        signal: call.signal.signal,
    };
}
/** Undefined when fetch rejects. */
export async function sendCall(session, call) {
    if (session !== undefined)
        return session.send(call);
    return fetched(call, {
        method: call.method,
        headers: call.body === undefined
            ? call.headers
            : { ...call.headers, "content-type": "application/json" },
        ...(call.body === undefined ? {} : { body: call.body }),
        redirect: "error",
        signal: call.signal.signal,
    });
}
async function fetched(call, init) {
    try {
        return await call.fetch(call.url, init);
    }
    catch {
        return undefined;
    }
}
/** `"lost"` consumes the answer; any other answer comes back readable. */
async function keyLost(response) {
    if (response.status !== 400 || response.headers.get(HEADER_VERSION) === VERSION)
        return response;
    // Read once: cancelling an oversized clone would wait for its unread twin.
    let bytes;
    try {
        bytes = await readBoundedBody(response, MAX_ERROR_BYTES);
    }
    catch {
        await response.body?.cancel().catch(() => undefined);
        return new Response(null, { status: response.status, headers: response.headers });
    }
    let answer;
    try {
        answer = JSON.parse(new TextDecoder().decode(bytes));
    }
    catch {
        answer = undefined;
    }
    if (typeof answer === "object" &&
        answer !== null &&
        "code" in answer &&
        answer.code === KEY_LOST) {
        return "lost";
    }
    return new Response(bytes.slice(), { status: response.status, headers: response.headers });
}
const refused = (check) => new ClientError("CLIENT_PROVER_TEE_ATTESTATION", { details: { check } });
const encryptionError = (check) => new ClientError("CLIENT_PROVER_TEE_ENCRYPTION", { details: { check } });
