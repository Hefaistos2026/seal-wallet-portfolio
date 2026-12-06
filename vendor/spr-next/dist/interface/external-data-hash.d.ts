import type { Address, Bytes32, TransactExternalData } from "./types.js";
export interface SettlementAccounts {
    readonly asset: Address;
    readonly user: Address;
}
export interface ExternalDataHashInput extends TransactExternalData {
    readonly instructionDiscriminator: number;
    readonly settlementAccounts: readonly SettlementAccounts[];
    readonly resolvedOwnerTags: readonly Bytes32[];
}
export declare function externalDataHash(input: ExternalDataHashInput): Bytes32;
