import { ClientError } from "../../error.js";
export type GpuRequirement = "optional" | "required";
export type PolicyCommon = Readonly<{
    gpu: GpuRequirement;
    maxAgeSecs: number;
}>;
export type AttestationClaims = Readonly<{
    nonce: Uint8Array;
    hpkePublicKey: Uint8Array;
    nowSecs: number;
}>;
export type PlatformVerdict = Readonly<{
    reportData: Uint8Array;
    imageId: Uint8Array;
    tcbStatus?: string;
}>;
export type PlatformModule<Policy extends Readonly<{
    platform: string;
}>> = Readonly<{
    platform: Policy["platform"];
    /** False refuses a GPU requirement and any GPU verdict. */
    hostsGpu: boolean;
    /** DER roots, empty when the verifier library pins its own. */
    anchors: readonly Uint8Array[];
    policy: (fields: PolicyFields, common: PolicyCommon) => Policy;
    pinsJson: (policy: Policy) => Readonly<Record<string, unknown>>;
    verify: (evidence: unknown, policy: Policy, claims: AttestationClaims, anchors: readonly Uint8Array[]) => PlatformVerdict;
}>;
/** Refuses a field no reader asked for. */
export declare class PolicyFields {
    #private;
    constructor(json: unknown);
    get(name: string): unknown;
    hex(name: string, bytes?: number): string;
    /** Undefined only when the field is absent. */
    optionalHex(name: string, bytes: number): string | undefined;
    hexList(name: string, bytes: number): readonly string[];
    strings(name: string): readonly string[];
    records<T>(name: string, decode: (fields: PolicyFields) => T): readonly T[];
    finish(): void;
}
export declare const invalidPolicy: (path: string) => ClientError;
export declare const policyDecode: import("../../../interface/decode.js").WireDecoder;
export declare const refused: (check: string) => ClientError;
export declare const evidenceDecode: import("../../../interface/decode.js").WireDecoder;
/** Accepts either hex case. */
export declare function evidenceBytes(value: unknown, path: string, length?: number): Uint8Array;
