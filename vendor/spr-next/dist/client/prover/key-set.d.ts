import { type ExpectedProvingKey } from "../../interface/proving-keys.js";
import { ClientError } from "../error.js";
/** One key of a `ProvingKeySet`, with the download of its zopro conversion. */
export type ProvingKeySetKey = Readonly<{
    /** The zopro file name: the key name with `.key` replaced by `.zopro`. */
    file: string;
    /** Size in bytes of the zopro download. */
    size: number;
    /** SHA-256 of the zopro download, 64 lowercase hex digits. */
    sha256: string;
    /** SHA-256 of the gnark proving key the on-chain verifying key belongs to. */
    keySha256: string;
    url: string;
}>;
/**
 * The confidential signer and merge keys of one protocol release, read from
 * the `/proving-keys` answer of an attested prover by
 * `SprClient.fetchProvingKeySet`. Only that call creates one. Pass it as
 * `provingKeys` so every proof comes from these keys; a client holds one set
 * for its lifetime, so a rotation never mixes releases.
 */
export declare class ProvingKeySet {
    #private;
    /** SHA-256 over the names, gnark digests and zopro downloads of the set, 64 lowercase hex digits. */
    readonly cacheKey: string;
    private constructor();
    /** The key `name`, such as `transfer_confidential_2_2.key`. A name outside the set throws `CLIENT_PROVING_KEY_SET`. */
    key(name: string): ProvingKeySetKey;
}
/** `value` if the parser issued it, else `CLIENT_INVALID_CONFIG` naming `field`. */
export declare function checkedProvingKeySet(value: unknown, field: string): ProvingKeySet;
/**
 * The key of `set` a proof for `key` must come from. A circuit outside the
 * set fails: its compiled pin may belong to another release.
 */
export declare function expectedFromSet(set: ProvingKeySet, key: ExpectedProvingKey): ExpectedProvingKey;
/**
 * The gnark digest of each key of `set`, by name. A prover check under a set
 * compares only these: the set refuses every other circuit, so a rotated key
 * outside it does not matter.
 */
export declare function setPins(set: ProvingKeySet): Readonly<Record<string, string>>;
/** A refused runtime key set, `check` naming why, as Rust `ClientError::ProvingKeySet`. */
export declare function refused(check: string): ClientError;
/**
 * Parse the decrypted `/proving-keys` answer of an attested prover, as Rust
 * `ProvingKeySet::from_attested_response`. The set covers every confidential
 * signer and merge key the SDK pins; verifying keys of other circuits are
 * ignored. Every refusal is `CLIENT_PROVING_KEY_SET`.
 */
export declare function provingKeySetFromCatalog(value: unknown): ProvingKeySet;
