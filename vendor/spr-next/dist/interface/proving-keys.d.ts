/**
 * The sha256 of every proving key the program's verifying keys were
 * generated from, by key file name as `proving-keys.lock` and the prover's
 * `GET /proving-keys` name them. Mirrors the `PROVING_KEY_SHA256S` tables of
 * the Rust interface and nullifier-tree crates;
 * `test/proving-keys.test.ts` pins it to
 * `prover/server/prover/provingkeys/proving-keys.lock`. A proving-key
 * rotation updates this table in the same change.
 */
export declare const PROVING_KEY_SHA256S: Readonly<Record<string, string>>;
/** A prove request's circuit, as the prover names its key file. */
export type ProvingKeyCircuit = {
    readonly circuit: "transfer-confidential";
    readonly nInputs: number;
    readonly nOutputs: number;
} | {
    readonly circuit: "transfer-confidential-eddsa";
    readonly nInputs: number;
    readonly nOutputs: number;
} | {
    readonly circuit: "transfer-eddsa-ring";
    readonly nInputs: number;
    readonly nOutputs: number;
} | {
    readonly circuit: "transfer-ring";
    readonly nInputs: number;
    readonly nOutputs: number;
} | {
    readonly circuit: "transfer-ring-authority";
    readonly nInputs: number;
    readonly nOutputs: number;
} | {
    readonly circuit: "merge";
    readonly nInputs: number;
} | {
    readonly circuit: "merge-ring";
    readonly nInputs: number;
};
/** The proving key a proof must come from. */
export type ExpectedProvingKey = Readonly<{
    name: string;
    sha256: string;
}>;
/**
 * The key file the prover proves `request` with and the sha256 its verifying
 * key pins, mirroring the prover's `determineTransferKeyPath` and
 * `mergeKeyPath`. A shape without a committed verifying key throws
 * `INTERFACE_INVALID_SHAPE`: the program could not verify its proof.
 */
export declare function expectedProvingKey(request: ProvingKeyCircuit): ExpectedProvingKey;
