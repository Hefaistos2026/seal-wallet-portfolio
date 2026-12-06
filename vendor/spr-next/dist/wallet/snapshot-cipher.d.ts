import type { ShieldedAddress, ShieldedKeypair } from "../keypair/shielded.js";
import type { WalletStateCipher } from "./persisted.js";
/**
 * AES-256-GCM over the snapshot, keyed from the keypair's viewing secret under
 * the snapshot domain. The tag binds the wallet identity and the snapshot
 * version, a modified snapshot or one sealed for another wallet fails to open.
 */
export declare function walletSnapshotCipher(keypair: ShieldedKeypair): WalletStateCipher;
/**
 * `walletSnapshotCipher` for a wallet whose viewing secret lives elsewhere:
 * `key` is the AES-GCM key `walletSnapshotKey` derives from material the key
 * holder handed out, the envelope and its identity binding are the same.
 */
export declare function keyedWalletSnapshotCipher(identity: ShieldedAddress, key: CryptoKey): WalletStateCipher;
/**
 * The snapshot key `walletSnapshotCipher` derives from a viewing secret, over
 * 32 bytes of key material the caller obtained instead. Consumes
 * `consumeSecret`, wiping it on both success and failure; pass a copy if
 * the caller needs to retain its buffer.
 */
export declare function walletSnapshotKey(consumeSecret: Uint8Array): Promise<CryptoKey>;
