import { PolicyFields, invalidPolicy } from "./platform.js";
import { PLATFORMS, isTeePlatform, } from "./registry.js";
/** Parses a bare policy or its `{ deployment: ... }` JSON file wrapper. No I/O is performed. */
export function teePolicyFromJson(json) {
    if (typeof json === "object" && json !== null && Object.hasOwn(json, "deployment")) {
        const file = new PolicyFields(json);
        json = file.get("deployment");
        file.finish();
    }
    const fields = new PolicyFields(json);
    const gpu = fields.get("gpu");
    if (gpu !== "optional" && gpu !== "required")
        throw invalidPolicy("gpu");
    const maxAgeSecs = fields.get("max_age_secs");
    if (typeof maxAgeSecs !== "number" || !Number.isSafeInteger(maxAgeSecs) || maxAgeSecs <= 0) {
        throw invalidPolicy("max_age_secs");
    }
    const platform = fields.get("platform");
    if (typeof platform !== "string" || !isTeePlatform(platform))
        throw invalidPolicy("platform");
    const module = PLATFORMS[platform];
    if (gpu === "required" && !module.hostsGpu)
        throw invalidPolicy("gpu");
    const policy = module.policy(fields, { gpu, maxAgeSecs });
    fields.finish();
    return Object.freeze(policy);
}
/** Revalidates a caller-built policy that skipped {@link teePolicyFromJson}. */
export function checkedTeePolicy(policy) {
    if (!isTeePlatform(policy.platform))
        throw invalidPolicy("platform");
    return teePolicyFromJson({
        platform: policy.platform,
        ...pinsJson(policy.platform, policy),
        gpu: policy.gpu,
        max_age_secs: policy.maxAgeSecs,
    });
}
function pinsJson(platform, policy) {
    return PLATFORMS[platform].pinsJson(policy);
}
