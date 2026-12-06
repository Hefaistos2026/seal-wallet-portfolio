import { findAssociatedTokenPda } from "@solana-program/token";
import { getAddressEncoder, getProgramDerivedAddress, isOffCurveAddress, } from "@solana/kit";
import { copyBytes, encodeBase58, fail, sha256, unsigned, unsignedBigint } from "../internal.js";
import { SHIELDED_POOL_CPI_AUTHORITY, SHIELDED_POOL_PROGRAM_ID, SOL_INTERFACE, SPL_TOKEN_PROGRAM_ID, } from "../program.js";
const encoder = new TextEncoder();
const addressEncoder = getAddressEncoder();
const PDA_MARKER = encoder.encode("ProgramDerivedAddress");
/**
 * Synchronous `find_program_address` for the shielded pool. Kit's derivation is
 * async because it hashes through WebCrypto; the client needs its default tree
 * inside a synchronous constructor, so this mirrors Kit byte for byte and is
 * pinned against it in the tests.
 */
function findShieldedPoolAddressSync(seeds) {
    const programId = addressEncoder.encode(SHIELDED_POOL_PROGRAM_ID);
    for (let bump = 255; bump > 0; bump -= 1) {
        const candidate = encodeBase58(sha256(Uint8Array.from([...seeds.flatMap((seed) => [...seed]), bump, ...programId, ...PDA_MARKER])));
        if (isOffCurveAddress(candidate))
            return [candidate, bump];
    }
    fail("INTERFACE_INVALID_ADDRESS", { reason: "no viable PDA bump" });
}
function derive(seed, address) {
    return getProgramDerivedAddress({
        programAddress: SHIELDED_POOL_PROGRAM_ID,
        seeds: [
            encoder.encode(seed),
            ...(address === undefined ? [] : [addressEncoder.encode(address)]),
        ],
    });
}
/**
 * Named for Rust's `pda::nullifier_pda`: the account the pool creates for a
 * spent nullifier, seeded by the input tree and the nullifier itself.
 */
export async function nullifierPda(tree, nullifier) {
    return getProgramDerivedAddress({
        programAddress: SHIELDED_POOL_PROGRAM_ID,
        seeds: [
            encoder.encode("nullifier"),
            addressEncoder.encode(tree),
            copyBytes(nullifier, 32, "nullifier"),
        ],
    });
}
export async function nullifierPdaAddress(tree, nullifier) {
    return (await nullifierPda(tree, nullifier))[0];
}
export async function cachePda(rentSponsor, nonce) {
    const seed = new Uint8Array(8);
    new DataView(seed.buffer).setBigUint64(0, unsignedBigint(nonce, (1n << 64n) - 1n, "nonce"), true);
    return getProgramDerivedAddress({
        programAddress: SHIELDED_POOL_PROGRAM_ID,
        seeds: [encoder.encode("cache"), addressEncoder.encode(rentSponsor), seed],
    });
}
export async function cacheAddress(rentSponsor, nonce) {
    return (await cachePda(rentSponsor, nonce))[0];
}
/**
 * Named for Rust's `pda::tree_with_bump`: the pool creates every tree at
 * `["tree", tree_id as u16 LE]`, so tree 0 is the default tree.
 */
export function treeWithBump(treeId) {
    const seed = new Uint8Array(2);
    new DataView(seed.buffer).setUint16(0, unsigned(treeId, 0xffff, "treeId"), true);
    return findShieldedPoolAddressSync([encoder.encode("tree"), seed]);
}
export function treeAddress(treeId) {
    return treeWithBump(treeId)[0];
}
export async function ringAuthAddress(ringProgramId) {
    const [address] = await getProgramDerivedAddress({
        programAddress: ringProgramId,
        seeds: [encoder.encode("ring_auth")],
    });
    return address;
}
export async function protocolConfigAddress() {
    return (await derive("protocol_config"))[0];
}
export function solInterfaceAddress() {
    return SOL_INTERFACE;
}
export function shieldedPoolCpiAuthorityAddress() {
    return SHIELDED_POOL_CPI_AUTHORITY;
}
export async function splAssetCounterAddress() {
    return (await derive("spl_asset_counter"))[0];
}
export async function splAssetRegistryAddress(mint) {
    return (await derive("spl_asset_registry", mint))[0];
}
/**
 * Named for Rust's `pda::spl_interface_with_bump`. The seed stays
 * `spl_asset_vault`, which is the seed Rust pins too.
 */
export function splInterfaceWithBump(mint) {
    return derive("spl_asset_vault", mint);
}
export async function splAssetVaultAddress(mint) {
    return (await splInterfaceWithBump(mint))[0];
}
export async function associatedTokenAddress(owner, mint, tokenProgram) {
    return (await findAssociatedTokenPda({
        owner,
        mint,
        tokenProgram: tokenProgram ?? SPL_TOKEN_PROGRAM_ID,
    }))[0];
}
