import type { RequestContext } from "../interface/types.js";
export interface ComposedSignal {
    readonly signal: AbortSignal;
    readonly timedOut: () => boolean;
    cleanup(): void;
}
export declare function composeSignal(context: RequestContext | undefined): ComposedSignal;
