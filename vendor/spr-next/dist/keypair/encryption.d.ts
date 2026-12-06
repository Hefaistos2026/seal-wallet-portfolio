import type { X25519PublicKey } from "./x25519.js";
export declare function applyTransferCipher(secret: Uint8Array, counterparty: X25519PublicKey, ephemeralPublicKey: X25519PublicKey, recipientPublicKey: X25519PublicKey, input: Uint8Array, salt: Uint8Array, slotIndex: number, infoLabel?: string): Uint8Array;
