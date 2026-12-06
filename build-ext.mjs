// Bundles Seal Wallet's entry points (what build.sh used to do with the esbuild CLI, same flags), plus ONE scoped
// change to the Helius SDK made at build time (the SDK files stay untouched): ConfidentialTransfer refuses inputs not
// owned by the sender, but a Private Swap spends the maker's quote note too. Only inputs that src/pswap-core.ts puts
// into globalThis.__sealRfqInputs (exactly the maker's note, for one constructor call) skip that one owner check.
// If the SDK text ever changes, the build fails instead of guessing.
import { build } from "esbuild";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
const ANCHOR = "            if (!equalBytes(input.utxo.owner.toBytes(), owner.signingPublicKey.toBytes()) ||";
export const swapInputs = {
  name: "seal-private-swap-inputs",
  setup(b) {
    b.onLoad({ filter: /spr-next[\\/]dist[\\/]transaction[\\/]instructions[\\/]transact\.js$/ }, async a => {
      const src = await readFile(a.path, "utf8");
      if (src.split(ANCHOR).length !== 2) throw new Error("SDK changed: the ConfidentialTransfer owner check was not found exactly once");
      return { contents: src.replace(ANCHOR, "            if (globalThis.__sealRfqInputs?.has(input)) return;\n" + ANCHOR), loader: "js", resolveDir: dirname(a.path) };
    });
  },
};
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop())) {
  for (const e of ["background", "panel", "approve", "content", "inpage"]) {
    await build({ entryPoints: [`src/${e}.ts`], bundle: true, platform: "browser", format: e === "content" || e === "inpage" ? "iife" : "esm", minify: true, target: "chrome116",
      legalComments: "none", loader: { ".png": "dataurl" }, outfile: `dist/${e}.js`, logLevel: "warning", plugins: [swapInputs],
      nodePaths: [resolve("node_modules/.pnpm/node_modules")] });   // what the pnpm esbuild shim sets (NODE_PATH)
  }
}
