import { hexToBytes } from "@noble/hashes/utils.js";
import { wireDecoder } from "../../../interface/decode.js";
import { ClientError } from "../../error.js";
/** Refuses a field no reader asked for. */
export class PolicyFields {
    #record;
    #read = new Set();
    constructor(json) {
        this.#record = policyDecode.record(json, "tee");
    }
    get(name) {
        this.#read.add(name);
        return Object.hasOwn(this.#record, name) ? this.#record[name] : undefined;
    }
    hex(name, bytes) {
        return policyHex(this.get(name), name, bytes);
    }
    /** Undefined only when the field is absent. */
    optionalHex(name, bytes) {
        return this.get(name) === undefined ? undefined : this.hex(name, bytes);
    }
    hexList(name, bytes) {
        return Object.freeze(policyDecode.list(this.get(name), name).map((hex) => policyHex(hex, name, bytes)));
    }
    strings(name) {
        return Object.freeze(policyDecode.list(this.get(name), name).map((text) => policyDecode.string(text, name)));
    }
    records(name, decode) {
        return Object.freeze(policyDecode.list(this.get(name), name).map((entry) => {
            const fields = new PolicyFields(entry);
            const decoded = decode(fields);
            fields.finish();
            return decoded;
        }));
    }
    finish() {
        const unread = Object.keys(this.#record).find((key) => !this.#read.has(key));
        if (unread !== undefined)
            throw invalidPolicy(unread);
    }
}
export const invalidPolicy = (path) => new ClientError("CLIENT_INVALID_CONFIG", { details: { field: `tee.${path}` } });
export const policyDecode = wireDecoder(invalidPolicy);
export const refused = (check) => new ClientError("CLIENT_PROVER_TEE_ATTESTATION", { details: { check } });
export const evidenceDecode = wireDecoder(() => refused("malformed_attestation"));
/** Accepts either hex case. */
export function evidenceBytes(value, path, length) {
    const hex = evidenceDecode.string(value, path);
    if (!/^(?:[0-9a-fA-F]{2})*$/u.test(hex))
        throw refused("malformed_attestation");
    const bytes = hexToBytes(hex);
    if (length !== undefined && bytes.length !== length)
        throw refused("malformed_attestation");
    return bytes;
}
/** Lowercase hex, of exactly `bytes` bytes when given. */
function policyHex(value, path, bytes) {
    const hex = policyDecode.string(value, path);
    if (!/^(?:[0-9a-f]{2})*$/u.test(hex))
        throw invalidPolicy(path);
    if (bytes !== undefined && hex.length !== bytes * 2)
        throw invalidPolicy(path);
    return hex;
}
