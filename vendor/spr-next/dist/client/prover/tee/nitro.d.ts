import { type GpuRequirement, type PlatformModule } from "./platform.js";
/** Lowercase hex. */
export type NitroMeasurement = Readonly<{
    pcr0: string;
    pcr1: string;
    pcr2: string;
}>;
export type AwsNitroPolicy = Readonly<{
    platform: "aws-nitro";
    measurements: readonly NitroMeasurement[];
    /** Lowercase hex, holds across reboots only on a KMS deployment. */
    hpkePublicKey?: string;
    gpu: GpuRequirement;
    maxAgeSecs: number;
}>;
export declare const AWS_NITRO: PlatformModule<AwsNitroPolicy>;
