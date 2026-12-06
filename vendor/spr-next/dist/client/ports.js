import { equalBytes } from "../interface/bytes.js";
import { intentHash } from "../transaction/wallet/intent.js";
export class AuthorizedPrivateTransaction {
    #authorization = true;
    constructor() {
        void this.#authorization;
    }
}
class AuthorizedPrivateTransactionToken extends AuthorizedPrivateTransaction {
    constructor() {
        super();
    }
}
const authorizedPrivateTransactions = new WeakMap();
/** @internal */
export function mintAuthorizedPrivateTransaction(material, approvedIntentHash) {
    const token = new AuthorizedPrivateTransactionToken();
    Object.freeze(token);
    authorizedPrivateTransactions.set(token, {
        material: Object.freeze({
            ...material,
            intent: Object.freeze({ ...material.intent }),
            setupInstructions: Object.freeze([...(material.setupInstructions ?? [])]),
        }),
        approvedIntentHash: new Uint8Array(approvedIntentHash),
    });
    return token;
}
/** @internal */
export function authorizedPrivateTransactionMaterial(value) {
    if (!(value instanceof AuthorizedPrivateTransaction))
        return undefined;
    const state = authorizedPrivateTransactions.get(value);
    if (state === undefined ||
        !equalBytes(intentHash(state.material.intent), state.approvedIntentHash)) {
        return undefined;
    }
    return state.material;
}
