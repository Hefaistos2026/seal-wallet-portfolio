import { getBase58Decoder, getBase58Encoder, getBase64Decoder, getBase64Encoder, isAddress, isSignature, } from "@solana/kit";
const base58Decoder = getBase58Decoder();
const base58Encoder = getBase58Encoder();
const base64Decoder = getBase64Decoder();
const base64Encoder = getBase64Encoder();
/** Exact positional batch decoding; sparse arrays must not hide missing answers. */
export function decodeBatch(value, count, decode, invalid) {
    const values = wireDecoder(invalid).list(value, "batch");
    if (values.length !== count)
        throw invalid();
    return Array.from({ length: count }, (_, index) => {
        const decoded = decode(values[index]);
        if (decoded === undefined)
            throw invalid();
        return decoded;
    });
}
export function wireDecoder(invalid) {
    const string = (value, path) => {
        if (typeof value !== "string")
            throw invalid(path);
        return value;
    };
    const signedInteger = (value, path) => {
        if (typeof value === "number" && Number.isSafeInteger(value))
            return BigInt(value);
        if (typeof value === "string" && /^-?\d+$/u.test(value))
            return BigInt(value);
        throw invalid(path);
    };
    const base64 = (value, path) => {
        const text = string(value, path);
        let bytes;
        try {
            bytes = new Uint8Array(base64Encoder.encode(text));
        }
        catch {
            throw invalid(path);
        }
        if (base64Decoder.decode(bytes) !== text)
            throw invalid(path);
        return bytes;
    };
    return Object.freeze({
        record(value, path) {
            if (typeof value !== "object" || value === null || Array.isArray(value))
                throw invalid(path);
            return value;
        },
        list(value, path) {
            if (!Array.isArray(value))
                throw invalid(path);
            return value;
        },
        string,
        boolean(value, path) {
            if (typeof value !== "boolean")
                throw invalid(path);
            return value;
        },
        address(value, path) {
            const text = string(value, path);
            if (!isAddress(text))
                throw invalid(path);
            return text;
        },
        signature(value, path) {
            const text = string(value, path);
            if (!isSignature(text))
                throw invalid(path);
            return text;
        },
        signedInteger,
        integer(value, path) {
            const result = signedInteger(value, path);
            if (result < 0n)
                throw invalid(path);
            return result;
        },
        base64,
        base58(value, path) {
            const text = string(value, path);
            let bytes;
            try {
                bytes = new Uint8Array(base58Encoder.encode(text));
            }
            catch {
                throw invalid(path);
            }
            if (base58Decoder.decode(bytes) !== text)
                throw invalid(path);
            return bytes;
        },
        fixedBytes(value, length, path) {
            const bytes = base64(value, path);
            if (bytes.length !== length)
                throw invalid(path);
            return bytes;
        },
    });
}
