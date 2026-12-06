# Seal Wallet: Private Portfolio

**Long Tail hackathon (CoinGecko API × Superteam), Consumer Apps track.**

Seal Wallet is an open-source Solana wallet for Chrome with a **private balance** inside [Helius Privacy Rings](https://www.helius.dev/docs/privacy).
Private balances are invisible to every portfolio tracker, so until now a private wallet meant flying blind: no USD value, no 24h change, no P&L.

**Private Portfolio** fixes that without giving up privacy. It values the public *and* the private balance with **CoinGecko onchain data**, draws 30-day sparklines, computes a **private P&L in the browser**, shows CoinGecko's token facts on tap, and makes a shareable card. Your address, amounts and history never leave the device.

- Live on [seal.army/wallet](https://seal.army/wallet/) (Chrome Web Store listing: Seal Wallet)
- **Demo video (72 s):** [watch on X](https://x.com/sealdotarmy/status/2129551588725240102)

<p><img src="screenshots/1-portfolio.png" width="300" alt="Private Portfolio"> <img src="screenshots/2-share-card.png" width="520" alt="Share card (sample numbers)"></p>
<p><sub>Left: the portfolio tab. Right: the share card (sample numbers): percentages only, no address, no amounts.</sub></p>

## What is new since 1 December 2026

Everything in this list was built during the hackathon (1–15 Dec). The rest of the wallet (keys, public/private wallet, sends, swaps, Ops, messenger) existed before.

| Version | New |
|---|---|
| 0.14.10 | **Private Portfolio** tab (`src/portfolio.ts`): public + private totals in USD, 24h change, 30-day sparklines, token cards, private average-cost P&L, share card |
| 0.14.10–0.14.13 | Solflare Private Mode compatibility (same private balance in both wallets) |
| 0.14.14–0.14.16 | Ring Portal: move value between the private balance and 39 other chains |
| 0.14.17 | **Safety check before an Ops buy** (ok / caution / risky with the reasons, from CoinGecko token data) and a **new share card**: total private P&L, allocation bar, each token's share and open P&L, percentages only |
| new | [`examples/price-proxy`](examples/price-proxy): a standalone CoinGecko proxy with the exact routes the portfolio calls, so anyone can run the data side themselves |

## How the CoinGecko API is used

The wallet never calls CoinGecko directly and never holds an API key. It sends **only token mint addresses** to seal.army's proxy, which calls the CoinGecko onchain API with the key kept server-side. CoinGecko never sees the user's IP, address or amounts. [`examples/price-proxy`](examples/price-proxy) is a standalone copy of those routes (same requests, same answers) that you can run and inspect.

| Wallet feature | Proxy route | CoinGecko endpoint |
|---|---|---|
| USD value, 24h change, market cap, liquidity, volume of every holding (≤30 per call) | `/api/term/market?mints=` | `GET /onchain/simple/networks/solana/token_price/{addresses}` with `include_market_cap`, `include_24hr_vol`, `include_24hr_price_change`, `include_total_reserve_in_usd` |
| 30-day sparklines + the price of the day of every past receipt (P&L) | `/api/term/daily?mint=` | `GET /onchain/networks/solana/tokens/{address}/pools` (top pool), then `GET /onchain/networks/solana/pools/{pool}/ohlcv/day` (≤180 daily closes) |
| Token card: CoinGecko score, verified flag, holders, top-10 share, mint/freeze authority, honeypot flag | `/api/term/tokinfo?mint=` | `GET /onchain/networks/solana/tokens/{address}/info` |
| Safety check before an Ops buy: liquidity, pool age, holders, top-10 share, authorities, honeypot flag, CoinGecko score → ok / caution / risky (our own rules) | `/api/term/safety?mint=` | `GET /onchain/networks/solana/tokens/{address}/info`, `GET /onchain/networks/solana/tokens/{address}`, `GET /onchain/networks/solana/tokens/{address}/pools` |

The P&L is average-cost: every receipt (deposit, received, swap in) is valued at the CoinGecko daily close of its day; every outflow realizes against the average cost. It runs entirely in `src/portfolio.ts`, on history the wallet decrypts locally. "Data provided by CoinGecko" is shown under the portfolio and on the share card.

## How Solana is used

- The **public balance** is read from Solana RPC (SOL, SPL and Token-2022).
- The **private balance** lives in **Helius Privacy Rings** (a Solana program with zero-knowledge proofs). The wallet derives the private keys on the device, finds its notes, decrypts the private history and proves its own transactions (`src/ring.ts`).
- Private sends, deposits, withdrawals and swaps are Solana transactions; seal.army's relayer pays the network fee of private transactions so the private wallet needs no public SOL.

## Run it

Needs Node.js 20+ and pnpm 10.

```bash
pnpm install --frozen-lockfile
bash build.sh                 # bundles src/ into dist/ (+ a reproducible zip)
```

Load `dist/` in Chrome: `chrome://extensions` → Developer mode → **Load unpacked**. Create or import a wallet, then open the **portfolio** section of the side panel.

To run the price data yourself:

```bash
cd examples/price-proxy
cp env.example .env           # put your CoinGecko key in it (Demo or Pro), or leave it empty for the keyless API
node --env-file=.env server.mjs
```

No secrets are in this repository: the only key the data side needs is `COINGECKO_KEY`, read from `.env` on the server.

---

## About Seal Wallet

A Solana wallet for Chrome (Manifest V3) by [seal.army](https://seal.army).

- **Public wallet**: SOL, tokens (SPL + Token-2022) and NFTs: send, receive, burn, recover rent from empty token accounts.
- **Private wallet (the ring)**: deposit SOL or tokens into [Helius Privacy Rings](https://www.helius.dev/docs/privacy), send privately to a `name.ring` or a `ring:` receive code, withdraw. seal.army pays the network fee of private transactions.
- **.ring names**, an **end-to-end encrypted messenger**, **sealed auctions**.
- **Connects to Solana sites** through the Wallet Standard (Solana mainnet only). Every request opens an approval window.
- **Several wallets in one app**: create a seed phrase, import one (12/24 words), or import a single private key. Unlimited accounts per seed.

## How your keys are kept

- New seed phrases are 24 words (256 bits of entropy from `crypto.getRandomValues`, BIP39). Accounts use the Solana path `m/44'/501'/i'/0'` (SLIP-0010 ed25519), the same as Phantom and Solflare.
- Seed phrases and imported keys are stored **only on your device**, encrypted with your password: scrypt (N=2^15, r=8, p=1) derives an AES-256-GCM key. Nothing is ever sent to seal.army or anyone else.
- While unlocked, keys live only in `chrome.storage.session` (memory, cleared when the browser closes, not readable by web pages or content scripts). Auto-lock after a chosen number of minutes.
- The seed phrase and private keys are shown only after you enter the password again.
- Before every signature the wallet shows what will be signed: the summary, the programs called, every account, and the exact message / transaction bytes (base64), with a link to the Solana Explorer inspector.
- The seal.army private wallet is derived exactly like on seal.army: SHA-256 of the ed25519 signature of the message `seal.army: sign to unlock your private wallet.\n\nThis does not move any funds and costs nothing.`
- No remote code, no `eval`, no analytics. Private-wallet features talk to `https://seal.army` (it forwards to Helius without exposing any key). A custom RPC can be set for the public chain.

## Build it yourself (reproducible)

Needs Node.js 20+ and pnpm 10.

```bash
pnpm install --frozen-lockfile
bash build.sh
```

`build.sh` bundles `src/` into `dist/`, writes `seal-wallet-<version>.zip` (deterministic: sorted names, fixed timestamps) and `seal-wallet-<version>.files.sha256`. The SHA-256 of your zip, and of every file in it, must match the ones published on [seal.army/wallet](https://seal.army/wallet/).

## Verify a release

Each release on seal.army/wallet has `SHA256SUMS`, `MD5SUMS` and `SHA256SUMS.sig`, an ed25519 signature made with the seal.army release key (`seal-army-release-key.pem`, also printed on the page).

```bash
sha256sum -c SHA256SUMS
openssl pkeyutl -verify -pubin -inkey seal-army-release-key.pem -rawin -in SHA256SUMS -sigfile SHA256SUMS.sig
```

You can also compare the files Chrome installed (on the `chrome://extensions` card: Details, then the extension's folder) with `seal-wallet-<version>.files.sha256`.

## Layout

- `src/keys.ts`: seed phrases, derivation, the encrypted vault
- `src/background.ts`: service worker; the only place that opens the vault and signs
- `src/panel.ts`: the wallet screens (side panel)
- `src/ring.ts`: the private wallet (Privacy Rings through seal.army), tokens, NFTs, names, messages, auctions
- `src/inpage.ts`, `src/content.ts`, `src/approve.ts`: the Wallet Standard provider for sites and its approval window
- `static/`: manifest, HTML, CSS, icons
- `CHANGELOG.md`: what changed in each version
