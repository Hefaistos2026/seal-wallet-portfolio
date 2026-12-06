import { getProgramDerivedAddress } from "@solana/kit";
import { bytes31, bytes32 } from "../keypair/bytes.js";
import { BLINDING_LENGTH } from "../keypair/constants.js";
import { ownerHash } from "../keypair/hash.js";
import { NullifierKey } from "../keypair/nullifier-key.js";
import { ShieldedPublicKey } from "../keypair/public-key.js";
import { ShieldedAddress } from "../keypair/shielded.js";
import {} from "../keypair/x25519.js";
import { TransactionError } from "../transaction/error.js";
/** @experimental */
export class ProgramOwner {
    pda;
    #publicKey;
    constructor(pda) {
        try {
            this.#publicKey = ShieldedPublicKey.fromPda(pda);
        }
        catch (cause) {
            throw new TransactionError("TRANSACTION_INVALID_ADDRESS", { reason: "programOwner" }, cause);
        }
        this.pda = pda;
        Object.freeze(this);
    }
    static async find(seeds, programId) {
        let pda;
        try {
            [pda] = await getProgramDerivedAddress({ programAddress: programId, seeds: [...seeds] });
        }
        catch (cause) {
            throw new TransactionError("TRANSACTION_INVALID_ADDRESS", { reason: "programDerivedAddress" }, cause);
        }
        return new ProgramOwner(pda);
    }
    static nullifierKey() {
        return NullifierKey.fromSecret(bytes31(new Uint8Array(BLINDING_LENGTH)));
    }
    static nullifierPublicKey() {
        const key = ProgramOwner.nullifierKey();
        try {
            return key.publicKey();
        }
        finally {
            key.destroy();
        }
    }
    publicKey() {
        return this.#publicKey;
    }
    ownerTag() {
        return this.#publicKey.confidentialViewTag();
    }
    ownerHash() {
        return bytes32(ownerHash(this.#publicKey.ownerProofInputHash(), ProgramOwner.nullifierPublicKey()));
    }
    address(viewingPublicKey) {
        return ShieldedAddress.forPda({
            pda: this.pda,
            nullifierPublicKey: ProgramOwner.nullifierPublicKey(),
            viewingPublicKey,
        });
    }
}
