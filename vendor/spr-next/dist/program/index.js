/**
 * Experimental clients for ZK programs that own SPP UTXOs: program-owned
 * identities, the generated circuit transactions, and the accounts of a CPI
 * into `transact`. Every export may change in any release.
 *
 * @experimental
 * @module
 */
export { ShieldedPda } from "./shielded-pda.js";
export { ProgramOwner } from "./program-owner.js";
export { bindProgramTransaction, decodeProgramTransaction, toProgramWalletUtxo, } from "./program-transaction.js";
export { transactCpiAccounts } from "../interface/instructions/index.js";
