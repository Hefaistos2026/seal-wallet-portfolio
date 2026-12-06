import { DSTACK_TDX } from "./dstack.js";
import { AWS_NITRO } from "./nitro.js";
export const PLATFORMS = Object.freeze({
    "dstack-tdx": DSTACK_TDX,
    "aws-nitro": AWS_NITRO,
});
export function isTeePlatform(name) {
    return Object.hasOwn(PLATFORMS, name);
}
