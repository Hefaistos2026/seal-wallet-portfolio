export function bytesToBigInt(bytes) {
    let value = 0n;
    for (const byte of bytes)
        value = (value << 8n) | BigInt(byte);
    return value;
}
export function bytesKey(value) {
    return [...value].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
export function concatBytes(...parts) {
    const output = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
    let offset = 0;
    for (const part of parts) {
        output.set(part, offset);
        offset += part.length;
    }
    return output;
}
// Reads every byte instead of returning at the first difference, so the time
// taken does not reveal where secret-derived bytes diverge.
export function equalBytes(left, right) {
    if (left.length !== right.length)
        return false;
    let difference = 0;
    for (let index = 0; index < left.length; index++) {
        difference |= (left[index] ?? 0) ^ (right[index] ?? 0);
    }
    return difference === 0;
}
export function isZero(bytes) {
    return bytes.every((byte) => byte === 0);
}
export function rightAlign(bytes) {
    const result = new Uint8Array(32);
    result.set(bytes, 32 - bytes.length);
    return result;
}
