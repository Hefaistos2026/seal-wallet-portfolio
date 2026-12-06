import type { RequestContext } from "../interface/types.js";
type JsonObject = Record<string, unknown>;
export interface JsonRpcCall {
    readonly fetch: typeof globalThis.fetch;
    readonly url: URL;
    readonly rpcMethod: string;
    readonly params: unknown;
    readonly id: string | number;
    readonly maxRequestBytes: number;
    readonly maxResponseBytes: number;
}
export declare function postJsonRpc(call: JsonRpcCall, context?: RequestContext): Promise<unknown>;
export declare function isObject(value: unknown): value is JsonObject;
export {};
