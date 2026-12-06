import type { Bytes32, RequestContext } from "../../interface/types.js";
import type { ViewingKey } from "../../keypair/viewing-key.js";
import type { DecryptRequest, DeriveRequest, ShieldedKeys, TransactionKeyRequest } from "./keys.js";
/**
 * Synchronous view over a `ShieldedKeys` for code that decodes in one pass
 * and cannot await per item. A lookup that has no answer yet returns
 * `undefined` and is recorded; `resolve` fetches every recorded request in one
 * batched call per method, and the caller runs its pass again. A pass is a
 * pure function of its inputs and the answers, so repeating it is exact, and
 * the number of rounds is the depth of the dependency chain (plaintext, then
 * the nullifier over it), not the number of items.
 * @internal
 */
export declare class KeyMemo {
    #private;
    constructor(keys: ShieldedKeys);
    decrypt(request: DecryptRequest): Uint8Array | undefined;
    derive(request: DeriveRequest): Bytes32 | undefined;
    /** Owned by the memo until `destroy`; callers use it, they do not destroy it. */
    transactionKey(request: TransactionKeyRequest): ViewingKey | undefined;
    pending(): boolean;
    resolve(context?: RequestContext): Promise<void>;
    destroy(): void;
}
