import { nextPageToken, validatePage } from "../interface/page.js";
import { getAddressEncoder, getBase64Decoder, getBase64Encoder, } from "@solana/kit";
import { runKitRpc } from "../client/kit.js";
import { initializePoseidon } from "../hasher/index.js";
import { ClientError } from "../client/error.js";
import { DEFAULT_INDEXER_POLL_CONFIG, } from "../client/retry.js";
import { bytesKey } from "../interface/bytes.js";
import { decodeSplAssetRegistry } from "../interface/accounts.js";
import { SHIELDED_POOL_PROGRAM_ID } from "../interface/program.js";
import { StateDiscriminator } from "../interface/state.js";
import { TransactionError } from "../transaction/error.js";
import { decodeOutputData } from "../transaction/serialization/codecs.js";
import { checkKeysIdentity, checkViewingPublicKeys, } from "../transaction/wallet/keys.js";
import {} from "../transaction/wallet/state.js";
import { decryptTransactions } from "../transaction/wallet/sync.js";
import { WalletError, wrapWalletError } from "./error.js";
import { advanceSessionCheckpoints, beginSyncSession, ensureSessionAsset, sealSyncDelta, sessionCheckpoint, } from "./sync-session.js";
const addressEncoder = getAddressEncoder();
const base64Decoder = getBase64Decoder();
const base64Encoder = getBase64Encoder();
/** Every on-chain SPL asset registration, an unsupported or partial scan fails, never reads as empty. */
export async function fetchSplAssetRegistrations(registryRpc, context) {
    const accounts = await runKitRpc("getProgramAccounts", context, (abortSignal) => registryRpc.solanaRpc
        .getProgramAccounts(SHIELDED_POOL_PROGRAM_ID, {
        commitment: registryRpc.commitment,
        encoding: "base64",
        filters: [
            { dataSize: 48n },
            {
                memcmp: {
                    offset: 0n,
                    encoding: "base64",
                    bytes: base64Decoder.decode(Uint8Array.of(StateDiscriminator.splAssetRegistry)),
                },
            },
        ],
    })
        .send({ abortSignal }));
    // The filters matched only asset registries, an account that fails to
    // decode means the RPC did not honour the query and the whole listing is
    // suspect.
    const registrations = [];
    for (const [index, { account }] of accounts.entries()) {
        const invalid = (cause) => new ClientError("CLIENT_INVALID_RPC_RESPONSE", {
            details: { method: "getProgramAccounts", path: `$.result[${String(index)}]` },
            ...(cause === undefined ? {} : { cause }),
        });
        if (account.owner !== SHIELDED_POOL_PROGRAM_ID)
            throw invalid();
        try {
            const registry = decodeSplAssetRegistry(new Uint8Array(base64Encoder.encode(account.data[0])));
            registrations.push({ assetId: registry.assetId, mint: registry.mint });
        }
        catch (cause) {
            throw invalid(cause);
        }
    }
    return Object.freeze(registrations);
}
export async function backfillAssetRegistry(wallet, registryRpc, context) {
    let inserted = 0;
    for (const { assetId, mint } of await fetchSplAssetRegistrations(registryRpc, context)) {
        if (wallet.ensureAsset(assetId, mint))
            inserted++;
    }
    return inserted;
}
function positiveInteger(value, field, maximum = Number.MAX_SAFE_INTEGER) {
    if (!Number.isSafeInteger(value) || value < 1 || value > maximum) {
        throw new WalletError("WALLET_INVALID_SYNC_CONFIG", { details: { field, value } });
    }
    return value;
}
/**
 * The stable tags a wallet asks the indexer about: one shielded-identity
 * signing tag for confidential transactions and one bootstrap tag per held
 * viewing key for deposits and key rotation. The bootstrap tag is the key's
 * u-coordinate, so the public keys are enough to derive it.
 *
 * Keys that do not belong to this wallet are refused here rather than by the
 * decrypt pass further down, because a tag is a query the indexer sees: a
 * wallet handed the wrong keys must not publish any of them before the
 * mismatch is noticed.
 */
function walletQueryTags(wallet, keys) {
    checkKeysIdentity(keys, wallet.identity);
    const held = checkViewingPublicKeys(keys, wallet.identity);
    const tags = new Map();
    const add = (tag) => {
        tags.set(bytesKey(tag), tag);
    };
    add(wallet.identity.signingPublicKey.confidentialViewTag());
    for (const key of held)
        add(key.x());
    return [...tags.values()];
}
/**
 * Nullifiers of unspent UTXOs.
 *
 * A nullifier appears at most once on chain, so once its spend is known the
 * answer is final. Cost tracks the unspent count, not history.
 */
function walletQueryNullifiers(wallet) {
    const nullifiers = new Map();
    for (const entry of wallet.utxos()) {
        if (entry.spent)
            continue;
        nullifiers.set(bytesKey(entry.nullifier), entry.nullifier);
    }
    return [...nullifiers.values()];
}
function walletHasUnknownMint(wallet) {
    const registry = wallet.registry;
    for (const entry of wallet.utxos()) {
        try {
            registry.assetId(entry.utxo.asset);
        }
        catch (error) {
            if (error instanceof TransactionError && error.code === "TRANSACTION_UNKNOWN_MINT") {
                return true;
            }
            throw error;
        }
    }
    return false;
}
/**
 * Rust admits any payload `decode_output_data` accepts, not only one already
 * flagged proofless: the deposit's own `ProoflessOutput` parse happens later, in
 * the wallet, and screening on the scheme here would drop a deposit the wallet
 * can still read.
 */
function isDecodablePayload(payload) {
    try {
        decodeOutputData(payload);
        return true;
    }
    catch {
        return false;
    }
}
function compareStrings(left, right) {
    return left < right ? -1 : left > right ? 1 : 0;
}
function compareAddresses(left, right) {
    const leftBytes = addressEncoder.encode(left);
    const rightBytes = addressEncoder.encode(right);
    for (let index = 0; index < leftBytes.length; index++) {
        const difference = (leftBytes[index] ?? 0) - (rightBytes[index] ?? 0);
        if (difference !== 0)
            return difference;
    }
    return 0;
}
function compareBySlotThenSignature(left, right) {
    if (left.slot !== right.slot)
        return left.slot < right.slot ? -1 : 1;
    return (compareStrings(left.txSignature, right.txSignature) ||
        compareStrings(shieldedTransactionKey(left), shieldedTransactionKey(right)));
}
/**
 * Output contexts and nullifiers identify both indexed events and synthesized
 * proofless deposits, which have no event index. A signature alone would
 * collapse multiple events in one transaction.
 */
function shieldedTransactionKey(transaction) {
    return [
        transaction.txSignature,
        ...transaction.outputSlots.map(({ outputContext }) => `${outputContext.tree}:${String(outputContext.leafIndex)}:${bytesKey(outputContext.hash)}`),
        ...transaction.nullifiers.map(bytesKey),
    ].join("|");
}
/**
 * Deposits are ordered by their leaf position first so that replaying a sync
 * inserts them in tree order regardless of which page surfaced them.
 *
 * Rust sorts an `Option`, where `None` comes first, and compares the tree as an
 * address, which orders by its 32 bytes. Base58 and byte order disagree once the
 * encodings differ in length, so a slot with no output must sort first and the
 * tree must be compared decoded.
 */
function compareDeposits(left, right) {
    const leftSlot = left.outputSlots[0]?.outputContext;
    const rightSlot = right.outputSlots[0]?.outputContext;
    if (leftSlot === undefined || rightSlot === undefined) {
        return Number(leftSlot !== undefined) - Number(rightSlot !== undefined);
    }
    const tree = compareAddresses(leftSlot.tree, rightSlot.tree);
    if (tree !== 0)
        return tree;
    if (leftSlot.leafIndex !== rightSlot.leafIndex) {
        return leftSlot.leafIndex < rightSlot.leafIndex ? -1 : 1;
    }
    return compareBySlotThenSignature(left, right);
}
/**
 * Reads a chunk's history above its checkpoint and returns the next
 * checkpoint, the final page's snapshot slot. Photon commits each block with
 * its transactions, so that page proves every match at or below the slot was
 * returned. Tokens only continue this scan, they are never persisted.
 */
async function readChunk(method, scan, request) {
    const invalid = (path) => () => new ClientError("CLIENT_INVALID_RPC_RESPONSE", { details: { method, path } });
    const filters = scan.checkpoint === undefined ? undefined : { slot: { gt: scan.checkpoint } };
    let token;
    // Taken once per page, so a retried page keeps the sync's freshness gate.
    let rpcConfig = scan.nextRpcConfig();
    for (;;) {
        const controls = {
            ...(filters === undefined ? {} : { filters }),
            ...(token === undefined ? {} : { paginationToken: token }),
            limit: scan.pageLimit.value,
        };
        let page;
        try {
            page = await request(controls, rpcConfig);
        }
        catch (error) {
            // Too large for the SDK or Photon: ask for the same page at half the limit.
            const tooLarge = error instanceof ClientError && error.code === "CLIENT_INDEXER_RESPONSE_TOO_LARGE";
            if (!tooLarge || controls.limit === 1)
                throw error;
            scan.pageLimit.value = Math.floor(controls.limit / 2);
            continue;
        }
        try {
            validatePage(page, { ...controls, limit: BigInt(controls.limit) });
        }
        catch {
            throw invalid("$")();
        }
        const next = nextPageToken(page, token, invalid("$.paginationToken"));
        if (next === null)
            return page.context.slot;
        token = next;
        rpcConfig = scan.nextRpcConfig();
    }
}
async function collectShieldedTransactions(input, context) {
    const method = "getShieldedTransactionsByTags";
    return readChunk(method, input, async (controls, rpcConfig) => {
        const response = await input.indexer.getShieldedTransactionsByTags({ tags: input.chunk, ...controls }, rpcConfig, context);
        for (const transaction of response.data.flatMap((item) => item.events)) {
            // Photon can surface a proofless deposit here before flagging it. Those
            // are collected from the encrypted-utxo endpoint instead, so taking them
            // twice would store the same UTXO under two keys.
            if (transaction.proofless)
                continue;
            const key = shieldedTransactionKey(transaction);
            if (!input.out.has(key))
                input.out.set(key, transaction);
        }
        return response;
    });
}
async function collectProoflessDeposits(input, context) {
    const method = "getEncryptedUtxosByTags";
    return readChunk(method, input, async (controls, rpcConfig) => {
        const response = await input.indexer.getEncryptedUtxosByTags({ tags: input.chunk, ...controls }, rpcConfig, context);
        for (const match of response.data.flatMap((item) => item.outputs)) {
            if (match.txViewingPk !== undefined || match.salt !== undefined)
                continue;
            const key = [
                match.txSignature,
                match.outputSlot.outputContext.tree,
                String(match.outputSlot.outputContext.leafIndex),
                bytesKey(match.outputSlot.outputContext.hash),
            ].join("|");
            if (input.out.has(key))
                continue;
            if (!isDecodablePayload(match.outputSlot.payload))
                continue;
            input.out.set(key, Object.freeze({
                slot: match.slot,
                txSignature: match.txSignature,
                outputSlots: Object.freeze([match.outputSlot]),
                messages: Object.freeze([]),
                nullifiers: Object.freeze([]),
                proofless: true,
            }));
        }
        return response;
    });
}
/**
 * Buckets keys by the checkpoint their stream was last read through.
 *
 * A chunk carries one slot filter, so keys at different checkpoints cannot
 * share a request. `undefined` (never queried) is its own group.
 */
function groupByCheckpoint(keys, checkpointFor) {
    const groups = new Map();
    for (const key of keys) {
        const checkpoint = checkpointFor(key);
        const group = groups.get(checkpoint);
        if (group === undefined)
            groups.set(checkpoint, { checkpoint, keys: [key] });
        else
            group.keys.push(key);
    }
    return [...groups.values()];
}
/**
 * Returns the slot the scan reached. An unspent nullifier matches nothing, so
 * the checkpoint comes from the snapshot, not from a row.
 */
async function collectShieldedTransactionsByNullifiers(input, context) {
    const method = "getShieldedTransactionsByNullifiers";
    return readChunk(method, input, async (controls, rpcConfig) => {
        const response = await input.indexer.getShieldedTransactionsByNullifiers({ nullifiers: input.chunk, ...controls }, rpcConfig, context);
        for (const transaction of response.data.flatMap((item) => item.events)) {
            if (transaction.proofless)
                continue;
            const key = shieldedTransactionKey(transaction);
            if (!input.out.has(key))
                input.out.set(key, transaction);
        }
        return response;
    });
}
export async function syncWallet(input, context) {
    return runLockedWalletSync(input, context, (report) => report);
}
/**
 * `after` runs inside the wallet's sync queue, once the commit landed and the
 * key session closed, no later sync starts before it settles.
 * @internal
 */
export async function runLockedWalletSync(input, context, after) {
    await initializePoseidon();
    // Writes stage in a session and commit once, a failed sync changes nothing.
    return input.wallet._withSyncLock(async () => after(await runWalletSync(input, input.keys, context)));
}
async function runWalletSync(input, keys, context) {
    try {
        const chunkSize = positiveInteger(input.config?.queryChunk ?? 64, "queryChunk");
        const pageLimit = {
            value: positiveInteger(input.config?.pageLimit ?? 1_000, "pageLimit", 1_000),
        };
        const clientConfig = input.client.indexerConfig;
        const poll = input.config?.retry ?? clientConfig?.poll ?? DEFAULT_INDEXER_POLL_CONFIG;
        const decryptConfig = { syncedAt: BigInt(Math.floor(Date.now() / 1_000)) };
        const validatedPoll = Object.freeze({ ...poll, numRetries: Math.max(poll.numRetries, 1) });
        const ungated = Object.freeze({ poll: validatedPoll });
        const requireSlot = input.config?.requireSlot ?? clientConfig?.requireSlot;
        // Freshness is established ONCE per sync, on the first indexer request, not on
        // every request. Applying it per request meant paying the wait per tag chunk,
        // per collector, per page.
        let pendingGate = requireSlot === undefined ? undefined : Object.freeze({ poll: validatedPoll, requireSlot });
        const nextRpcConfig = () => {
            if (pendingGate === undefined)
                return ungated;
            const gate = pendingGate;
            pendingGate = undefined;
            return gate;
        };
        const session = beginSyncSession(input.wallet);
        const transactions = new Map();
        const deposits = new Map();
        const tags = walletQueryTags(session.staging, keys);
        // Tags are grouped by the slot each was last read through, because a chunk
        // carries one slot filter. Mixing a tag at the tip with one learned this
        // sync would resume the new tag from the old one's checkpoint and skip its
        // history permanently -- which is why checkpoints are per tag, not per
        // wallet. `undefined` (never queried) is its own group.
        for (const stream of ["transactions", "proofless"]) {
            const groups = groupByCheckpoint(tags, (tag) => sessionCheckpoint(session, stream, bytesKey(tag)));
            for (const group of groups) {
                for (let offset = 0; offset < group.keys.length; offset += chunkSize) {
                    const chunk = group.keys.slice(offset, offset + chunkSize);
                    const collect = stream === "transactions" ? collectShieldedTransactions : collectProoflessDeposits;
                    const checkpoint = await collect({
                        indexer: input.client,
                        chunk,
                        pageLimit,
                        nextRpcConfig,
                        out: stream === "transactions" ? transactions : deposits,
                        checkpoint: group.checkpoint,
                    }, context);
                    advanceSessionCheckpoints(session, stream, chunk, checkpoint);
                }
            }
        }
        const scanNullifiers = async (nullifiers) => {
            const groups = groupByCheckpoint(nullifiers, (nullifier) => sessionCheckpoint(session, "nullifiers", bytesKey(nullifier)));
            for (const group of groups) {
                for (let offset = 0; offset < group.keys.length; offset += chunkSize) {
                    const chunk = group.keys.slice(offset, offset + chunkSize);
                    const checkpoint = await collectShieldedTransactionsByNullifiers({
                        indexer: input.client,
                        chunk,
                        pageLimit,
                        nextRpcConfig,
                        out: transactions,
                        checkpoint: group.checkpoint,
                    }, context);
                    advanceSessionCheckpoints(session, "nullifiers", chunk, checkpoint);
                }
            }
        };
        const queriedNullifiers = new Set();
        const initialNullifiers = walletQueryNullifiers(session.staging);
        for (const nullifier of initialNullifiers)
            queriedNullifiers.add(bytesKey(nullifier));
        await scanNullifiers(initialNullifiers);
        const orderedTransactions = () => [
            ...[...transactions.values()].sort(compareBySlotThenSignature),
            ...[...deposits.values()].sort(compareDeposits),
        ];
        let ordered = orderedTransactions();
        let report = await decryptTransactions({
            wallet: session.staging,
            keys,
            transactions: ordered,
            config: decryptConfig,
            context,
        });
        let registryRefreshed = false;
        if (report.unknownAssetIds.length > 0 ||
            report.unknownAssetFields.length > 0 ||
            walletHasUnknownMint(session.staging)) {
            registryRefreshed = true;
            if ((await backfillSessionRegistry(session, input.client, context)) > 0) {
                report = await decryptTransactions({
                    wallet: session.staging,
                    keys,
                    transactions: ordered,
                    config: decryptConfig,
                    context,
                });
            }
        }
        // A transaction found by a stable tag can create a UTXO that another
        // device already spent. Query each newly discovered nullifier once, then
        // stop: this is an explicit bounded backstop rather than a generic round
        // loop that re-queries the same stable tags.
        const followUpNullifiers = walletQueryNullifiers(session.staging).filter((nullifier) => !queriedNullifiers.has(bytesKey(nullifier)));
        const beforeFollowUp = transactions.size;
        await scanNullifiers(followUpNullifiers);
        if (transactions.size !== beforeFollowUp) {
            ordered = orderedTransactions();
            report = await decryptTransactions({
                wallet: session.staging,
                keys,
                transactions: ordered,
                config: decryptConfig,
                context,
            });
            if (!registryRefreshed &&
                (report.unknownAssetIds.length > 0 ||
                    report.unknownAssetFields.length > 0 ||
                    walletHasUnknownMint(session.staging))) {
                if ((await backfillSessionRegistry(session, input.client, context)) > 0) {
                    report = await decryptTransactions({
                        wallet: session.staging,
                        keys,
                        transactions: ordered,
                        config: decryptConfig,
                        context,
                    });
                }
            }
        }
        // An unresolved asset means a fetched UTXO was not stored. A commit would
        // advance the checkpoints past it and lose the UTXO until a full rescan.
        if (report.unknownAssetIds.length > 0 ||
            report.unknownAssetFields.length > 0 ||
            walletHasUnknownMint(session.staging)) {
            throw new WalletError("WALLET_UNRESOLVED_ASSET", {
                details: { unknownAssetIds: report.unknownAssetIds.map(String) },
            });
        }
        input.wallet._commitSync(sealSyncDelta(session), session.baseRevision);
        return report;
    }
    catch (cause) {
        throw wrapWalletError("WALLET_SYNC", cause);
    }
}
async function backfillSessionRegistry(session, client, context) {
    if (client.solanaRpc === undefined || client.commitment === undefined) {
        throw new WalletError("WALLET_INVALID_SYNC_CONFIG", {
            details: { field: client.solanaRpc === undefined ? "solanaRpc" : "commitment" },
        });
    }
    const registryRpc = { solanaRpc: client.solanaRpc, commitment: client.commitment };
    let inserted = 0;
    for (const { assetId, mint } of await fetchSplAssetRegistrations(registryRpc, context)) {
        if (ensureSessionAsset(session, assetId, mint))
            inserted++;
    }
    return inserted;
}
export function getPrivateTokenBalances(wallet) {
    return wallet.balances(true);
}
export function getPrivateTransactions(wallet) {
    return wallet.privateTransactions();
}
