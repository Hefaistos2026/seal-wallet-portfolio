import { bytesKey } from "../interface/bytes.js";
import { Wallet } from "../transaction/wallet/state.js";
/** @internal */
export function beginSyncSession(wallet) {
    return {
        staging: wallet._clone(),
        checkpoints: { transactions: new Map(), proofless: new Map(), nullifiers: new Map() },
        registryAdditions: [],
        baseRevision: wallet._revision,
    };
}
/** @internal Session advances shadow the committed value. */
export function sessionCheckpoint(session, stream, key) {
    return session.checkpoints[stream].get(key) ?? session.staging._syncCheckpoint(stream, key);
}
/** @internal */
export function advanceSessionCheckpoints(session, stream, keys, slot) {
    for (const key of keys) {
        session.checkpoints[stream].set(bytesKey(key), slot);
    }
}
/** @internal */
export function ensureSessionAsset(session, assetId, mint) {
    if (!session.staging.ensureAsset(assetId, mint))
        return false;
    session.registryAdditions.push({ assetId, mint });
    return true;
}
/** @internal */
export function sealSyncDelta(session) {
    return {
        ...session.staging._state(),
        lastSynced: session.staging.lastSynced,
        checkpoints: session.checkpoints,
        registryAdditions: session.registryAdditions,
    };
}
