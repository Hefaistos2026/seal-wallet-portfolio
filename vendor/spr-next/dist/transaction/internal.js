import { getAddressDecoder, getAddressEncoder, getBase58Encoder } from "@solana/kit";
import { MAX_POSEIDON_INPUTS, poseidon as hash } from "../hasher/index.js";
import { bytesToBigInt } from "../interface/bytes.js";
export { hashBytes } from "../hasher/index.js";
export { sha256Be } from "../keypair/hash.js";
import { TransactionError } from "./error.js";
const BN254_MODULUS = 21888242871839275222246405745257275088548364400416034343698204186575808495617n;
const addressDecoder = getAddressDecoder();
const addressEncoder = getAddressEncoder();
const base58Encoder = getBase58Encoder();
export const ZERO_32 = new Uint8Array(32);
export const U64_MAX = 0xffffffffffffffffn;
export function copy(bytes) {
    return new Uint8Array(bytes);
}
export function checked(bytes, length, name) {
    if (!(bytes instanceof Uint8Array) || bytes.length !== length) {
        throw new TransactionError("TRANSACTION_INVALID_LENGTH", {
            name,
            expected: length,
            actual: bytes instanceof Uint8Array ? bytes.length : -1,
        });
    }
    return new Uint8Array(bytes);
}
export function checkU64(value, name) {
    if (value < 0n || value > U64_MAX) {
        throw new TransactionError("TRANSACTION_INVALID_AMOUNT", {
            name,
            minimum: "0",
            maximum: U64_MAX.toString(),
            actual: value.toString(),
        });
    }
    return value;
}
export function bigIntBytes(value, length = 32) {
    const output = new Uint8Array(length);
    let remaining = value;
    for (let index = length - 1; index >= 0; index--) {
        output[index] = Number(remaining & 0xffn);
        remaining >>= 8n;
    }
    return output;
}
export function rightAlign(bytes) {
    if (bytes.length > 32) {
        throw new TransactionError("TRANSACTION_INVALID_LENGTH", {
            expectedMaximum: 32,
            actual: bytes.length,
        });
    }
    const output = new Uint8Array(32);
    output.set(bytes, 32 - bytes.length);
    return output;
}
function hashFields(inputs, code) {
    if (inputs.length < 1 || inputs.length > MAX_POSEIDON_INPUTS) {
        throw new TransactionError(code, { inputCount: inputs.length });
    }
    inputs.forEach((input, index) => {
        if (input.length > 32 || bytesToBigInt(input) >= BN254_MODULUS) {
            throw new TransactionError(code, { index, reason: "invalidField" });
        }
    });
    return hash(inputs);
}
export function poseidon(inputs) {
    return hashFields(inputs, "TRANSACTION_KEYPAIR");
}
export function commitmentPoseidon(inputs) {
    return hashFields(inputs, "TRANSACTION_POSEIDON");
}
export function hashChain(values) {
    const [first, ...remaining] = values;
    if (!first)
        return copy(ZERO_32);
    let hash = copy(first);
    for (const value of remaining)
        hash = poseidon([hash, value]);
    return hash;
}
/**
 * Folds `Poseidon(h, v)` over the nonzero entries in order, starting from the
 * first nonzero entry; a chain with no nonzero entry is zero. Zero entries are
 * skipped, so padding positions do not change the result. Mirrors Rust
 * `create_nonzero_hash_chain_from_slice`.
 */
export function nonZeroHashChain(values) {
    let hash = copy(ZERO_32);
    for (const value of values) {
        if (value.every((byte) => byte === 0))
            continue;
        hash = hash.every((byte) => byte === 0) ? copy(value) : poseidon([hash, value]);
    }
    return hash;
}
/**
 * Folds three elements per Poseidon call. The fold carries no length tag, so it
 * is injective only over the fixed-length public-input chains of one circuit.
 */
export function hashChain4(values) {
    const [first, ...remaining] = values;
    if (!first)
        return copy(ZERO_32);
    let hash = copy(first);
    for (let index = 0; index < remaining.length; index += 3) {
        hash = poseidon([
            hash,
            remaining[index] ?? ZERO_32,
            remaining[index + 1] ?? ZERO_32,
            remaining[index + 2] ?? ZERO_32,
        ]);
    }
    return hash;
}
export function rightHashChain(values) {
    const last = values.at(-1);
    if (!last)
        return copy(ZERO_32);
    let hash = copy(last);
    for (let index = values.length - 2; index >= 0; index -= 1) {
        hash = poseidon([values[index], hash]);
    }
    return hash;
}
export function random16() {
    const output = new Uint8Array(16);
    globalThis.crypto.getRandomValues(output);
    return output;
}
export function decodeAddress(address) {
    try {
        return new Uint8Array(addressEncoder.encode(address));
    }
    catch (cause) {
        try {
            return checked(new Uint8Array(base58Encoder.encode(address)), 32, "address");
        }
        catch (fallbackCause) {
            if (fallbackCause instanceof TransactionError)
                throw fallbackCause;
            throw new TransactionError("TRANSACTION_INVALID_ADDRESS", { address }, cause);
        }
    }
}
export function encodeAddress(bytes) {
    const input = checked(bytes, 32, "address");
    return addressDecoder.decode(input);
}
export function checked33(bytes) {
    return checked(bytes, 33, "public key");
}
