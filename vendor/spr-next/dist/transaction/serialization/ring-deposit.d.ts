import type { Address, Bytes32, EncryptedRingDepositData } from "../../interface/types.js";
/** Borsh body after the scheme byte. The ciphertext length is u32 here and u16 in the instruction. */
export interface RingDepositOutput {
    readonly ownerUtxoHash: Bytes32;
    readonly asset: Address;
    readonly amount: bigint;
    readonly dataHash?: Bytes32;
    readonly ringProgramId: Address;
    readonly ringDataHash: Bytes32;
    readonly encrypted: EncryptedRingDepositData;
}
export declare function decodeRingDepositOutput(body: Uint8Array): RingDepositOutput;
export type DepositPayloadDecoder = (bytes: Uint8Array) => Uint8Array;
