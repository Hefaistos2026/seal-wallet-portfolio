import { setTransactionMessageLifetimeUsingBlockhash, type Rpc, type RpcSubscriptions, type SolanaRpcApi, type SolanaRpcSubscriptionsApi } from "@solana/kit";
import type { RequestContext } from "../interface/types.js";
export type SolanaRpc = Rpc<SolanaRpcApi>;
export type SolanaRpcSubscriptions = RpcSubscriptions<SolanaRpcSubscriptionsApi>;
export interface LatestBlockhash {
    readonly blockhash: Parameters<typeof setTransactionMessageLifetimeUsingBlockhash>[0]["blockhash"];
    readonly lastValidBlockHeight: bigint;
}
/**
 * Without `fetch`, Solana RPC uses Kit's default transport and the global
 * `fetch`. Subscriptions use a WebSocket either way.
 */
export declare function createKitClients(input: Readonly<{
    solanaRpcUrl: string | URL;
    solanaRpcSubscriptionsUrl?: string | URL;
    fetch?: typeof globalThis.fetch;
}>): Readonly<{
    solanaRpc: SolanaRpc;
    solanaRpcSubscriptions: SolanaRpcSubscriptions;
}>;
export declare function runKitRpc<T>(method: string, context: RequestContext | undefined, operation: (abortSignal: AbortSignal) => Promise<T>): Promise<T>;
export declare function defaultSolanaRpcSubscriptionsUrl(value: string): string;
