import { type GpuRequirement, type PlatformModule } from "./platform.js";
/** The boot measurements of one OS image on one VM shape, lowercase hex. */
export type TdxMeasurement = Readonly<{
    mrtd: string;
    rtmr0: string;
    rtmr1: string;
    rtmr2: string;
}>;
/** Byte fields in lowercase hex. */
export type DstackTdxPolicy = Readonly<{
    platform: "dstack-tdx";
    appId: string;
    hpkePublicKey: string;
    /** The `id` the key-provider event names, the KMS root the app keys derive from. */
    keyProviderId: string;
    osImageHashes: readonly string[];
    measurements: readonly TdxMeasurement[];
    composeHashes: readonly string[];
    tcbStatuses: readonly string[];
    gpu: GpuRequirement;
    maxAgeSecs: number;
}>;
export declare const DSTACK_TDX: PlatformModule<DstackTdxPolicy>;
