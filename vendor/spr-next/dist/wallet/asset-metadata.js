import { getMintDecoder, getMintSize } from "@solana-program/token";
import { SPL_TOKEN_2022_PROGRAM_ID, SPL_TOKEN_PROGRAM_ID } from "../interface/program.js";
import { SOL_MINT } from "../transaction/asset.js";
import { WalletError } from "./error.js";
export async function fetchAssetMetadata(client, mint, context) {
    if (mint === SOL_MINT)
        return Object.freeze({ mint, decimals: 9 });
    let account;
    try {
        account = await client.getAccount(mint, context);
    }
    catch (cause) {
        throw new WalletError("WALLET_ASSET_METADATA", {
            details: { mint, reason: "fetch" },
            cause,
        });
    }
    if (account === undefined) {
        throw new WalletError("WALLET_ASSET_METADATA", { details: { mint, reason: "missing" } });
    }
    if (account.owner !== SPL_TOKEN_PROGRAM_ID && account.owner !== SPL_TOKEN_2022_PROGRAM_ID) {
        throw new WalletError("WALLET_ASSET_METADATA", { details: { mint, reason: "owner" } });
    }
    try {
        if (account.data.length < getMintSize())
            throw new Error();
        const decoded = getMintDecoder().decode(account.data.subarray(0, getMintSize()));
        if (!decoded.isInitialized)
            throw new Error();
        return Object.freeze({ mint, decimals: decoded.decimals });
    }
    catch {
        throw new WalletError("WALLET_ASSET_METADATA", { details: { mint, reason: "data" } });
    }
}
export class AssetMetadataCache {
    #client;
    #entries = new Map();
    constructor(client) {
        this.#client = client;
        this.#entries.set(SOL_MINT, Object.freeze({ mint: SOL_MINT, decimals: 9 }));
    }
    async get(mint, context) {
        const cached = this.#entries.get(mint);
        if (cached !== undefined)
            return cached;
        const metadata = await fetchAssetMetadata(this.#client, mint, context);
        this.#entries.set(mint, metadata);
        return metadata;
    }
    clear(mint) {
        if (mint === undefined) {
            this.#entries.clear();
            this.#entries.set(SOL_MINT, Object.freeze({ mint: SOL_MINT, decimals: 9 }));
            return;
        }
        if (mint !== SOL_MINT)
            this.#entries.delete(mint);
    }
}
