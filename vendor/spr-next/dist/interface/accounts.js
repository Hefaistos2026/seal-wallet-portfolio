import { decodeCacheAccount, decodeProtocolConfigAccount, decodeSplAssetCounterAccount, decodeSplAssetRegistryAccount, decodeRingConfigAccount, } from "./codecs/index.js";
export function decodeProtocolConfig(data) {
    return decodeProtocolConfigAccount(data);
}
export function decodeSplAssetCounter(data) {
    return decodeSplAssetCounterAccount(data);
}
export function decodeSplAssetRegistry(data) {
    return decodeSplAssetRegistryAccount(data);
}
export function decodeRingConfig(data) {
    return decodeRingConfigAccount(data);
}
export function decodeCache(data) {
    return decodeCacheAccount(data);
}
