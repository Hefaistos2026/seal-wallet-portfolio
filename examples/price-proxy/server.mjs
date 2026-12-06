// A minimal CoinGecko price proxy with the same three routes the wallet's Private Portfolio calls.
// The API key stays on this server; the wallet only sends token mints. No dependencies: Node.js 20+.
//
//   GET /api/term/market?mints=<mint>,<mint>,...   price, 24h change, market cap, liquidity, 24h volume (≤30 mints)
//   GET /api/term/daily?mint=<mint>                daily USD closes of the token's top pool (≤180 days), for the P&L
//   GET /api/term/tokinfo?mint=<mint>              CoinGecko token facts: score, holders, top-10 share, authorities
//
// Run:  cp env.example .env && edit it, then  node --env-file=.env server.mjs
import { createServer } from "node:http";

const KEY = process.env.COINGECKO_KEY || "", PLAN = process.env.COINGECKO_PLAN || "demo", PORT = Number(process.env.PORT || 8787);
const BASE = KEY ? `https://${PLAN === "pro" ? "pro-api" : "api"}.coingecko.com/api/v3/onchain` : "https://api.geckoterminal.com/api/v2";
const HDR = KEY ? { [PLAN === "pro" ? "x-cg-pro-api-key" : "x-cg-demo-api-key"]: KEY } : {};
const isMint = s => typeof s === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);
const num = x => (x == null || x === "" ? null : Number(x));

async function cg(path) {
  const r = await fetch(BASE + path, { headers: { accept: "application/json", ...HDR }, signal: AbortSignal.timeout(12_000) });
  if (!r.ok) throw new Error(`CoinGecko ${r.status}`);
  return r.json();
}
// one shared fetch per key and TTL, so many viewers of one token cost one upstream call
const cache = new Map();
function cached(key, ttl, f) {
  const c = cache.get(key); if (c && Date.now() - c.t < ttl) return c.v;
  const v = f(); cache.set(key, { t: Date.now(), v }); v.catch(() => cache.delete(key)); return v;
}

async function market(mints) {
  const a = (await cg(`/simple/networks/solana/token_price/${mints.join(",")}?include_market_cap=true&mcap_fdv_fallback=true&include_24hr_vol=true&include_24hr_price_change=true&include_total_reserve_in_usd=true`)).data?.attributes || {};
  const tokens = {};
  for (const m of mints) {
    const price = num(a.token_prices?.[m]); if (price == null) continue;
    tokens[m] = { price, change24h: num(a.h24_price_change_percentage?.[m]), mcap: num(a.market_cap_usd?.[m]), liquidity: num(a.total_reserve_in_usd?.[m]), volume24h: num(a.h24_volume_usd?.[m]) };
  }
  return { tokens, source: "CoinGecko" };
}
async function daily(mint) {
  const pool = (await cg(`/networks/solana/tokens/${mint}/pools?page=1`)).data?.[0]?.attributes?.address; if (!pool) return { days: [] };
  const j = await cg(`/networks/solana/pools/${pool}/ohlcv/day?aggregate=1&limit=180&currency=usd&token=${mint}`);
  return { pool, days: (j.data?.attributes?.ohlcv_list || []).map(r => [Number(r[0]), Number(r[4])]).filter(r => r[0] > 0 && r[1] > 0).sort((a, b) => a[0] - b[0]) };
}
async function tokinfo(mint) {
  const a = (await cg(`/networks/solana/tokens/${mint}/info`)).data?.attributes || {}, h = a.holders || {};
  return { name: a.name || "", symbol: a.symbol || "", score: num(a.gt_score), verified: !!a.gt_verified, holders: num(h.count), top10: num(h.distribution_percentage?.top_10),
    mintAuthority: a.mint_authority ?? null, freezeAuthority: a.freeze_authority ?? null, honeypot: a.is_honeypot ?? null };
}

createServer(async (req, res) => {
  const u = new URL(req.url, "http://x"), send = (code, body) => { res.writeHead(code, { "content-type": "application/json", "access-control-allow-origin": "*" }); res.end(JSON.stringify(body)) };
  try {
    const mint = u.searchParams.get("mint");
    if (u.pathname === "/api/term/market") {
      const ms = [...new Set((u.searchParams.get("mints") || "").split(",").filter(isMint))].slice(0, 30);
      if (!ms.length) return send(400, { error: "mints=<mint>,<mint>" });
      return send(200, await cached("m" + ms.sort().join(","), 60_000, () => market(ms)));
    }
    if (u.pathname === "/api/term/daily" && isMint(mint)) return send(200, await cached("d" + mint, 3_600_000, () => daily(mint)));
    if (u.pathname === "/api/term/tokinfo" && isMint(mint)) return send(200, await cached("i" + mint, 600_000, () => tokinfo(mint)));
    send(404, { error: "not found" });
  } catch (e) { send(502, { error: String(e.message || e) }) }
}).listen(PORT, () => console.log(`price proxy on http://127.0.0.1:${PORT} (${KEY ? `CoinGecko ${PLAN} API` : "GeckoTerminal keyless API"})`));
