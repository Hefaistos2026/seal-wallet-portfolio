import { sha256, sha512 } from "@noble/hashes/sha2.js";
import { equalBytes } from "@noble/curves/utils.js";
import { concatBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { evidenceBytes, evidenceDecode as decode, refused, } from "./platform.js";
import { PLATFORMS, } from "./registry.js";
const REPORT_DOMAIN = utf8ToBytes("zolana/prover-tee/v1/report");
/** Binds the session nonce, the encryption key and the NRAS digest into the evidence, zeros without a GPU. */
export function reportData(nonce, hpkePublicKey, gpuToken) {
    const gpuDigest = gpuToken === undefined ? new Uint8Array(32) : sha256(gpuToken);
    return sha512(concatBytes(REPORT_DOMAIN, nonce, hpkePublicKey, gpuDigest));
}
/**
 * Accepts the attestation only if its platform's evidence matches `policy` at
 * `nowSecs` and binds `nonce`, the HPKE key and the GPU verdict.
 */
export function verifyAttestation(json, policy, nonce, nowSecs, platforms = PLATFORMS) {
    const attestation = decode.record(json, "attestation");
    if (decode.string(attestation["platform"], "platform") !== policy.platform) {
        throw refused("platform");
    }
    const hpkePublicKey = evidenceBytes(attestation["hpke_public_key"], "hpke_public_key", 32);
    const gpu = attestation["gpu"];
    if (gpu !== null && typeof gpu !== "string")
        throw refused("malformed_attestation");
    if (gpu !== null && !platforms[policy.platform].hostsGpu)
        throw refused("gpu");
    const claims = Object.freeze({ nonce, hpkePublicKey, nowSecs });
    const verdict = platformVerdict(platforms, policy.platform, policy, attestation["evidence"], claims);
    const gpuToken = gpu === null ? undefined : utf8ToBytes(gpu);
    if (!equalBytes(verdict.reportData, reportData(nonce, hpkePublicKey, gpuToken))) {
        throw refused("report_data");
    }
    if (policy.gpu === "required" && gpuToken === undefined)
        throw refused("gpu_missing");
    return Object.freeze({
        platform: policy.platform,
        hpkePublicKey,
        imageId: verdict.imageId,
        ...(verdict.tcbStatus === undefined ? {} : { tcbStatus: verdict.tcbStatus }),
        gpuVerified: gpuToken !== undefined,
    });
}
function platformVerdict(platforms, platform, policy, evidence, claims) {
    const module = platforms[platform];
    return module.verify(evidence, policy, claims, module.anchors);
}
