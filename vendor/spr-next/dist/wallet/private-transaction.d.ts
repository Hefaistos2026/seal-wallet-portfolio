import { type AuthorizedPrivateTransaction } from "../client/ports.js";
import type { Bytes32, Instruction, RequestContext } from "../interface/types.js";
import type { ShieldedAddress } from "../keypair/shielded.js";
import type { ViewingKey } from "../keypair/viewing-key.js";
import { ProofInputUtxo } from "../transaction/utxo.js";
import { type ApprovalHandler } from "../transaction/wallet/intent.js";
import type { ShieldedKeys } from "../transaction/wallet/keys.js";
import type { Wallet, WalletUtxo } from "../transaction/wallet/state.js";
import { UnsignedPrivateTransaction } from "./actions.js";
/** @internal */
export declare function authorizePrivateTransaction(transaction: UnsignedPrivateTransaction, wallet: Wallet, keys: ShieldedKeys, setupInstructions?: readonly Instruction[], approve?: ApprovalHandler, context?: RequestContext, inCircuitOwner?: boolean): Promise<AuthorizedPrivateTransaction>;
/** A stored UTXO already carries the nullifier its sync derived. */
export declare function proofInputFromEntry(entry: WalletUtxo, address: ShieldedAddress): ProofInputUtxo;
/**
 * The per-transaction key exists for the one synchronous sealing step and is
 * destroyed with it, whether `use` returns or throws. `use` is synchronous so
 * the key cannot outlive the call.
 * @internal
 */
export declare function withTransactionKey<T>(keys: ShieldedKeys, firstNullifier: Bytes32, use: (tx: ViewingKey) => T extends Promise<unknown> ? never : T, context?: RequestContext): Promise<T>;
