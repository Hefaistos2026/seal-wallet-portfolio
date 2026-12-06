import type { Address, Bytes32, RequestContext } from "../interface/types.js";
import { PreparedMerge } from "../transaction/instructions/builders.js";
import type { ShieldedKeys } from "../transaction/wallet/keys.js";
import type { ProofInputUtxo } from "../transaction/utxo.js";
export declare function prepareMerge(input: Readonly<{
    keys: ShieldedKeys;
    inputs: readonly ProofInputUtxo[];
    invalidAnswers(): Error;
    outputTreeId?: number;
    ring?: Readonly<{
        programId: Address;
        outputDataHash?: Bytes32;
    }>;
}>, context?: RequestContext): Promise<PreparedMerge>;
