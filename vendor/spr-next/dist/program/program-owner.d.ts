import { type Address, type ReadonlyUint8Array } from "@solana/kit";
import { type Bytes32 } from "../keypair/bytes.js";
import { NullifierKey } from "../keypair/nullifier-key.js";
import { ShieldedPublicKey } from "../keypair/public-key.js";
import { ShieldedAddress } from "../keypair/shielded.js";
import { type X25519PublicKey } from "../keypair/x25519.js";
/** @experimental */
export type ProgramOwnerSeed = string | ReadonlyUint8Array;
/** @experimental */
export declare class ProgramOwner {
    #private;
    readonly pda: Address;
    constructor(pda: Address);
    static find(seeds: readonly ProgramOwnerSeed[], programId: Address): Promise<ProgramOwner>;
    static nullifierKey(): NullifierKey;
    static nullifierPublicKey(): Bytes32;
    publicKey(): ShieldedPublicKey;
    ownerTag(): Bytes32;
    ownerHash(): Bytes32;
    address(viewingPublicKey: X25519PublicKey): ShieldedAddress;
}
