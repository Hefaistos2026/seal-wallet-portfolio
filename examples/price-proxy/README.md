# price-proxy

A standalone copy of the three routes Seal Wallet's Private Portfolio calls, backed by the CoinGecko onchain API.
One file, no dependencies, Node.js 20+.

```bash
cp env.example .env              # COINGECKO_KEY + COINGECKO_PLAN (demo or pro); empty key = GeckoTerminal keyless API
node --env-file=.env server.mjs
curl "http://127.0.0.1:8787/api/term/market?mints=So11111111111111111111111111111111111111112"
curl "http://127.0.0.1:8787/api/term/daily?mint=So11111111111111111111111111111111111111112"
curl "http://127.0.0.1:8787/api/term/tokinfo?mint=So11111111111111111111111111111111111111112"
```

The key never leaves the server; callers send only token mints. Answers are cached (market 60 s, daily 1 h, token facts 10 min), so many wallets holding the same token cost one CoinGecko call.
