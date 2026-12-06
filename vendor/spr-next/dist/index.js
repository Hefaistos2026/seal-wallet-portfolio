import { SprClient } from "./client/index.js";
import { initializePoseidon } from "./hasher/index.js";
export { initializePoseidon };
/**
 * Connects a client and loads the hasher it needs.
 *
 * `solanaRpcUrl` is shared by all services unless a service-specific URL is
 * provided. Omitting all URLs uses the local stack ports.
 */
export async function createSprClient(config = {}) {
    await initializePoseidon();
    return new SprClient(config);
}
export { CANONICAL_CLIENT_ERROR_CODES, ClientError, DEFAULT_INDEXER_POLL_CONFIG, LocalKeys, } from "./client/index.js";
export { MergeEncryptionScheme, SHIELDED_POOL_PROGRAM_ID, SPL_TOKEN_2022_PROGRAM_ID, SPL_TOKEN_PROGRAM_ID, USER_REGISTRY_PROGRAM_ID, } from "./interface/index.js";
export { CompressedShieldedAddress, KeypairError, NullifierKey, ShieldedAddress, ShieldedKeypair, ShieldedPublicKey, SigningKey, ViewingKey, } from "./keypair/index.js";
export { Data, LocalShieldedKeys, formatAmount, parseAmount, SOL_MINT, TransactionError, Utxo, Wallet, deserializeWallet, serializeWallet, } from "./transaction/index.js";
export { AssetMetadataCache, buildDepositTransaction, buildKeyUpdateTransaction, buildMergeTransaction, buildMultiTransferTransaction, buildRegistrationTransaction, buildSetMergeEncryptionTransaction, buildSplitTransaction, buildTransferTransaction, buildWithdrawalTransaction, fetchTransactionSlots, fetchAssetMetadata, fetchViewingKeyOwners, getPrivateTokenBalances, getPrivateTransactions, loadPersistedWallet, syncPersistedWallet, syncWallet, viewingKeyIndex, keyedWalletSnapshotCipher, walletSnapshotCipher, walletSnapshotKey, WalletError, } from "./wallet/index.js";
