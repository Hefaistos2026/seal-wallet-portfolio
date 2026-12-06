import { Buffer } from "buffer";
(globalThis as any).Buffer ??= Buffer;
// The Helius SDK starts its Poseidon hasher (a wasm-bindgen module) with an older call style, and wasm-bindgen warns
// "using deprecated parameters for the initialization function". Harmless, but Chrome lists it on the extension's
// Errors page: drop exactly that message, keep every other warning.
const warn = console.warn.bind(console);
console.warn = (...a: unknown[]) => { if (typeof a[0] === "string" && a[0].startsWith("using deprecated parameters for the initialization function")) return; warn(...a) };
