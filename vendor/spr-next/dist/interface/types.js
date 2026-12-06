export const DepositAsset = Object.freeze({
    sol() {
        return Object.freeze({ kind: "sol" });
    },
    spl(accounts) {
        return Object.freeze({
            kind: "spl",
            accounts: Object.freeze({ ...accounts }),
        });
    },
});
/** The cache selection a cached selector declares, `undefined` on an uncached one. */
export function circuitCacheAccess(circuit) {
    switch (circuit.kind) {
        case "confidentialSignerCached":
        case "confidentialRingEddsaCached":
        case "anonymousRingEddsaCached":
        case "confidentialEddsaCached":
            return circuit.cacheAccess;
        default:
            return undefined;
    }
}
export const TransactWithdrawal = Object.freeze({
    sol(input) {
        return Object.freeze({ ...input, kind: "sol" });
    },
    spl(input) {
        return Object.freeze({ ...input, kind: "spl" });
    },
});
