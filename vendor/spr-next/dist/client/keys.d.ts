import type { Address, Bytes32, RequestContext } from "../interface/types.js";
import { NullifierKey } from "../keypair/nullifier-key.js";
import type { X25519PublicKey } from "../keypair/x25519.js";
import type { ShieldedAddress, ShieldedKeypair, ShieldedKeypairLike } from "../keypair/shielded.js";
import type { ProofInputUtxo } from "../transaction/utxo.js";
import type { ViewingKey } from "../keypair/viewing-key.js";
import { type DecryptRequest, type DeriveRequest, type TransactionKeyRequest } from "../transaction/wallet/keys.js";
import type { ProofAuthority, ProofService, WalletKeys, IndexedProofInputs, IndexedProofResult } from "./ports.js";
import type { MergeInputs, ProverInputs } from "./prover/types.js";
/**
 * A wallet's privacy roles held in-process. Answers `ShieldedKeys` from the
 * viewing and nullifier keys and `ProofAuthority` by completing the proof
 * inputs with the nullifier secret and forwarding them to the prover, the
 * same two things an enclave-backed implementation does behind its transport.
 * Application code takes `WalletKeys` and never learns which one it holds.
 */
export declare class LocalKeys implements WalletKeys {
    #private;
    private constructor();
    /** Copies the keypair's roles; the keypair stays the caller's. */
    static fromKeypair(keypair: ShieldedKeypair, proofs: ProofService): LocalKeys;
    /** Copies both keys; the caller's objects stay the caller's. */
    static fromKeys(input: Readonly<{
        address: ShieldedAddress;
        viewingKeys: readonly ViewingKey[];
        nullifierKey: NullifierKey;
    }>, proofs: ProofService): LocalKeys;
    /** `derivationSeed` is the Solana wallet's signature over its derivation message. */
    static fromDerivationSeed(input: Readonly<{
        solanaPublicKey: Address;
        derivationSeed: Uint8Array;
    }>, proofs: ProofService): LocalKeys;
    address(): ShieldedAddress;
    viewingPublicKeys(): readonly X25519PublicKey[];
    decrypt(requests: readonly DecryptRequest[]): Promise<readonly Uint8Array[]>;
    derive(requests: readonly DeriveRequest[]): Promise<readonly Bytes32[]>;
    transactionKeys(requests: readonly TransactionKeyRequest[]): Promise<readonly ViewingKey[]>;
    prove(inputs: ProverInputs, context?: RequestContext): Promise<Proof>;
    proveMerge(inputs: MergeInputs, context?: RequestContext): Promise<Proof>;
    proveIndexed(request: IndexedProofInputs, context?: RequestContext): Promise<IndexedProofResult>;
    destroy(): void;
}
/**
 * The proving half over a nullifier key held without its wallet. The key is
 * copied here and destroyed with this object.
 */
export declare class NullifierKeyProofAuthority implements ProofAuthority {
    #private;
    constructor(nullifierKey: NullifierKey, proofs: ProofService);
    prove(inputs: ProverInputs, context?: RequestContext): Promise<Proof>;
    proveMerge(inputs: MergeInputs, context?: RequestContext): Promise<Proof>;
    proveIndexed(request: IndexedProofInputs, context?: RequestContext): Promise<IndexedProofResult>;
    destroy(): void;
}
type Proof = Awaited<ReturnType<ProofService["prove"]>>;
/** @internal Adapts owner-bound local keys to the shared proof pipeline. */
export declare class KeypairProofAuthority implements ProofAuthority {
    #private;
    private constructor();
    static create(keypairs: readonly ShieldedKeypairLike[], inputs: readonly ProofInputUtxo[], proofs: ProofService): Promise<KeypairProofAuthority>;
    prove(inputs: ProverInputs, context?: RequestContext): Promise<Proof>;
    proveMerge(_inputs: MergeInputs, _context?: RequestContext): Promise<Proof>;
    proveIndexed(request: IndexedProofInputs, context?: RequestContext): Promise<IndexedProofResult>;
    destroy(): void;
}
export {};
