import { type TeePolicy } from "./registry.js";
export type { GpuRequirement } from "./platform.js";
/** Parses a bare policy or its `{ deployment: ... }` JSON file wrapper. No I/O is performed. */
export declare function teePolicyFromJson(json: unknown): TeePolicy;
/** Revalidates a caller-built policy that skipped {@link teePolicyFromJson}. */
export declare function checkedTeePolicy(policy: TeePolicy): TeePolicy;
