import { deserializeWallet, serializeWallet } from "../transaction/wallet/persistence.js";
import { WalletError, wrapWalletError } from "./error.js";
import { runLockedWalletSync } from "./sync.js";
/**
 * Seals and saves the snapshot exactly once, only after the sync commits. A
 * failed sync saves nothing. Serialize, seal, and save run inside the wallet's
 * sync queue, an overlapping call on the same wallet waits and cannot store a
 * stale snapshot, and `save` must not sync the same wallet. On
 * `WALLET_PERSIST` the in-memory wallet is committed and ahead of the store,
 * the previous snapshot stays valid, call again to retry the save.
 */
export async function syncPersistedWallet(input, context) {
    return runLockedWalletSync(input, context, async (report) => {
        const snapshot = await saveWalletSnapshot(input);
        return Object.freeze({ report, snapshot });
    });
}
export function savePersistedWallet(input) {
    return input.wallet._withSyncLock(() => saveWalletSnapshot(input));
}
async function saveWalletSnapshot(input) {
    const snapshot = serializeWallet(input.wallet);
    let sealed;
    try {
        sealed = await input.cipher.seal(snapshot);
    }
    catch (cause) {
        throw wrapWalletError("WALLET_SNAPSHOT", cause);
    }
    try {
        await input.store.save(sealed);
    }
    catch (cause) {
        throw wrapWalletError("WALLET_PERSIST", cause);
    }
    return snapshot;
}
/** The stored snapshot, opened and restored, or `undefined` for an empty store. */
export async function loadPersistedWallet(input) {
    let sealed;
    try {
        sealed = await input.store.load();
    }
    catch (cause) {
        throw wrapWalletError("WALLET_PERSIST", cause);
    }
    if (sealed === undefined)
        return undefined;
    let snapshot;
    try {
        snapshot = await input.cipher.open(sealed);
    }
    catch (cause) {
        if (cause instanceof WalletError)
            throw cause;
        throw wrapWalletError("WALLET_SNAPSHOT", cause);
    }
    try {
        return deserializeWallet(snapshot);
    }
    catch (cause) {
        throw wrapWalletError("WALLET_SNAPSHOT", cause);
    }
}
