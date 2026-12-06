import type { ComposedSignal } from "./signal.js";
export type TransportFailureKind = "config" | "context" | "aborted" | "timeout" | "request" | "requestTooLarge" | "responseTooLarge" | "http" | "contentType" | "text" | "json" | "envelope" | "missingResult" | "rpc";
/** JSON-safe facts, never server text or a network cause. */
export declare class TransportFailure extends Error {
    readonly kind: TransportFailureKind;
    readonly facts: Readonly<Record<string, unknown>>;
    constructor(kind: TransportFailureKind, message: string, facts?: Record<string, unknown>);
}
export interface EndpointPolicy {
    readonly field: string;
    /** Even loopback hosts need it for plain HTTP unless `allowLoopbackHttp` is set. */
    readonly allowInsecureHttp?: boolean;
    readonly allowLoopbackHttp?: boolean;
}
export declare function checkedEndpoint(value: unknown, policy: EndpointPolicy): URL;
/**
 * Takes the API key from the endpoint query or from `apiKey`, never both, and returns the
 * endpoint without it so the key rides only on requests, never on a displayed URL.
 */
export declare function checkedApiKey(endpoint: URL, apiKey: unknown): Readonly<{
    endpoint: URL;
    apiKey?: string;
}>;
/** Append a service path before its query, preserving the endpoint's query encoding. */
export declare function serviceUrl(endpoint: URL, path: string, apiKey?: string): URL;
/** The path of a `serviceUrl(endpoint, ...)` URL below `endpoint`. */
export declare function servicePath(endpoint: URL, url: URL): string;
/** Replace one query parameter without re-encoding any of the others. */
export declare function setUrlQuery(url: URL, name: string, value: string): void;
export declare function isLoopbackHost(hostname: string): boolean;
export declare function checkedFetch(value: unknown): typeof globalThis.fetch;
export interface HttpJsonRequest {
    readonly fetch: typeof globalThis.fetch;
    readonly url: URL;
    readonly body: string;
    readonly composed: ComposedSignal;
    readonly maxResponseBytes: number;
}
export declare function httpJson(request: HttpJsonRequest): Promise<unknown>;
/** No content-type check, no integer quoting. */
export declare function readBoundedJson(response: Response, maxBodyBytes: number): Promise<unknown>;
export declare function readBoundedBody(response: Response, maxBodyBytes: number): Promise<Uint8Array>;
