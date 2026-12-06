# Seal Wallet changelog

## 0.14.17 · 2026-12-06
- **Safety check before an Ops buy**: paste a token address and the wallet shows ok / caution / risky with the reasons (liquidity, pool age, holders and top-10 share, mint and freeze authority, honeypot flag, CoinGecko score). Risky tokens ask once more before the buy. Data from CoinGecko, checks are seal.army's own, only the token address is sent.
- **New portfolio share card**: your total private P&L, an allocation bar and each token's share of the bag with its open P&L. Still percentages only: no address, no amounts.

## 0.14.16 · 2026-12-04
- Source cleanup: comments only, no change in behavior.

## 0.14.15 · 2026-12-04
- Ring Portal: an error (for example a refund address that does not fit the chain) now disappears as soon as you change the form, and "create order" stays off until a fresh quote.

## 0.14.14 · 2026-12-04
- **Ring Portal** (new section): bring a coin from another chain (ZEC, BTC, ETH and the EVM chains, Tron and more) into your private balance as SOL or USDC: pick the coin, get a deposit address on that chain, send, and it arrives privately in this wallet. Or the other way: pay private SOL out to any coin on 39 chains in one tap. Routed by NEAR Intents and Relay, on Helius Privacy Rings. Refunds of outgoing orders come back to this wallet privately.

## 0.14.13 · 2026-12-02
- **Register for Solflare** (both modes): one button registers both your private wallets, the seal.army one and the Solflare-style one of your address, for 0.0035 SOL together (0.0022 if only one is missing). The fee can come from either private wallet. The button disappears once both are registered.
- Solflare mode: Receive shows your address (what Solflare and seal.army users pay) instead of the ring: code.

## 0.14.12 · 2026-12-02
- Solflare card: in Solflare mode it now shows when your seal.army private wallet is already Solflare-compatible, and which address the Solflare mode would register.

## 0.14.11 · 2026-12-02
- Solflare mode: registering for Solflare can now take the 0.0022 SOL from your seal.army private wallet when the Solflare-mode balance is empty (a direct private transfer between your own two private wallets, no seal.army fee).

## 0.14.10 · 2026-12-02
- New: **Solflare compatibility.** Private sends now also go to a normal Solana address when its owner has Solflare Private Mode (or any wallet registered in the Helius Privacy Rings registry). An address that can't receive privately is refused, never sent publicly.
- New: **enable Solflare compatibility** (optional, permanent, 0.0022 SOL from your private balance). It publishes your private wallet's address in the Helius registry so Solflare users can pay you privately. seal.army pays the registration; you only approve it.
- New: **private wallet mode** in the Private tab: *seal.army* (default, the same private wallet the website shows) or *Solflare* (the private wallet of your address itself, the Helius standard, so the same seed shows the same private balance in Seal Wallet and Solflare). Switching only changes which balance you see; nothing moves.
- New: **portfolio** tab: your public and private holdings in one view, with USD values and 24h change.

## 0.14.9 · 2026-12-01
- Store listing fix: shorter extension description (Chrome Web Store limit is 132 characters). No code changes since 0.14.8.

## 0.14.8 · 2026-12-01
- Balances: the public SOL card and the private balance card now have a **holdings dropdown**: everything that balance holds (SOL first, then tokens by USD value) with amounts and USD, so many tokens never crowd the screen.

## 0.14.7 · 2026-12-01
- Private swap: pick the pair. SOL ⇄ USDC and now **SOL ⇄ ARMY**, each token in its own pool with its own seal.army maker.
- The list of pairs comes from seal.army, so new pools appear in the wallet without a new release. Every token is still checked against the Privacy Rings registry on chain, and the confirm card still shows exactly what you pay and get.

## 0.14.6 · 2026-11-30
- Private swap: your device now builds, proves, signs **and simulates** the swap before the confirm card. A swap that would fail (a note already spent, a stale proof) stops right there with "nothing was sent", and the card shows "pre-check ✓ goes through". Quotes stay valid 45 s.
- Private swap: after you confirm you always get a clear outcome: "swapped ✓" or "nothing moved, your funds are untouched". If the maker gives no answer in time, the wallet checks your private balance to tell which one happened.

## 0.14.5 · 2026-11-29
- New: **private swap** (SOL ⇄ USDC) inside the Helius Privacy Rings, with the seal.army maker as the other side. One private transfer from and into your private balance: on chain there is no swap, no amounts, no tokens. You see a confirm card with what you pay and get, the rate, the 0.002 SOL network fee (already in the quote) and a live countdown; you need no public SOL. Your device builds and proves the transfer and signs first; the maker checks it pays exactly the quote and signs last. Same core as the private swap card in the Seal Ops Terminal.

## 0.14.4 · 2026-11-27
- Ops: safety checks on every quote from the seal.army relayer before anything is proved. The wallet now refuses a quote whose proved numbers differ from the ones it shows you, whose minimum is below the slippage, or whose relayer fee is more than a transaction costs. When the price moves and a fresh quote is needed, it goes through without asking only if it is no worse than what you approved; otherwise you see it again. With the normal relayer nothing changes for you.

## 0.14.3 · 2026-11-26
- .ring names: "transfer" gives a name to another private wallet. Only to a ring: receive code (never a public address or another name); the code is read back in full before you confirm, and seal.army applies it only while you still own the name.
- .ring names: with several names, "make main" picks the one the people you message see (and the only one they see). Click "main ✓" again to show all your names.
- The leftover ring call line under "get a .ring name" is gone.

## 0.14.2 · 2026-11-26
- USD values next to your balances: public SOL, private SOL, Ops holdings and every token (public and private), with totals per list. Prices come from seal.army (DexScreener, cached there for 60 s), so your IP and holdings never go to a price service.

## 0.14.1 · 2026-11-26
- New "history" section: everything your private wallet sent and received (deposits, private sends and receives, withdrawals), newest first, with date, token, amount and a tx link, plus a token filter. It is rebuilt from the chain with your own keys by the same sync as the balance; nothing is kept on seal.army.
- Who a send went to (.ring name, receive code, auction, name fee, withdrawal address) is remembered on this device only, from this version on. Received payments show no sender: the chain doesn't say who sent them.

## 0.14.0 · 2026-11-26
- Messages: delete a conversation. In a chat, "delete" (click twice) deletes everything you sent to that person on seal.army and clears the conversation for you; they keep only what they wrote. New messages still arrive.
- Messages: "delete all my messages on seal.army" under the conversations list deletes your inbox and every message you sent (click twice).

## 0.13.9 · 2026-11-25
- Ops: after every buy, the SOL change goes straight to your private balance (its network fee is included in the buy), so your SOL stays in one balance instead of being split over many Ops notes. The option to turn this off is gone.
- Ops: buying "from Ops SOL" when it is split over several notes no longer stops with "not enough in one Ops note". The wallet first moves your Ops SOL to your private balance (private, free) and buys from there, in the same click.

## 0.13.8 · 2026-11-25
- Messages: the conversations list now refreshes while a chat is open, so a new conversation (or "x new") shows up right away. Before, it appeared only after going back to the list.

## 0.13.7 · 2026-11-25
- Ops: when your private SOL is spread over many small notes (a trade spends at most 2), the wallet first combines them into one with a private transfer to yourself (free, seal.army pays the gas), then runs the buy. Before, it stopped with "not enough private SOL in your 2 largest private notes".

## 0.13.6 · 2026-11-24
- New: **Ops (Token Buy)**: buy and sell any Solana token from your private balance. The swap runs on Jupiter through one shared seal.army account, so it is not linked to you; what you buy lands in your Ops Balance (private notes with one-time keys). 0.1% fee. Limits per trade and per 24 h.
- Pay from private SOL, from Ops SOL, or from your public SOL (deposited into your private balance first, with a clear warning that this links your wallet).
- Custom amounts with 25% / 50% / Max (Max keeps 0.003 SOL aside for launchpad account rent, returned if unused); slippage auto (from the token and the trade size) or 0.5–10% or custom.
- Quote screen before every trade: what you get and the minimum, route, price impact, fees, and the one-time setup for the first trade of a token in Ops.
- Sell 25% / 50% / all; move Ops funds to your private balance (free, private) or SOL to any public address; optional automatic move of the SOL change after each buy.
- Proofs are made on your device (WebAssembly); seal.army's relayer only receives proofs and sends the transaction after a successful simulation.
- Look: small buttons in steel blue, white when selected; token images and tickers.

## 0.12.3 · 2026-11-24
- Private sends, withdrawals, names and bids: if the Helius prover check fails (seen after the wallet stayed open a long time), the wallet starts a fresh prover session and tries once more by itself. Nothing is signed or sent before the check passes.
- When it still fails, the message names the exact check that failed, so it can be diagnosed in one try.

## 0.12.2 · 2026-11-24
- Auto-lock now takes you straight to the password screen. Before, an open panel kept showing the wallet after it locked and a send failed with "locked".
- Using the panel keeps it unlocked: the auto-lock timer counts from your last click or key press, not from when you opened it.
- "send all" for public SOL: sends the whole balance minus the network fee and leaves the account at 0.
- Clear messages before signing when Solana would refuse a send: an amount that leaves less than the account minimum (dust), or too little SOL for a brand-new receiver. The minimum is read live from the network.
- The review screen shows the network fee and what stays in the account.

## 0.12.1 · 2026-11-23
- Withdraw private SOL to any public address. The destination field is prefilled with the active account and can be changed; a brand-new address with 0 SOL works too.
- seal.army's relayer pays the network fee for these withdrawals, so the user pays nothing.
- The review screen shows the destination before you sign ("this wallet" or the other address). Invalid addresses are refused before anything is signed.
- Token withdrawals still go to your own wallet only.

## 0.12.0 · 2026-11-22 · first public release
- The active account's .ring names in the header and on the wallet screen.

## Development builds (not published)
- 0.11.1: removed a harmless startup warning from the Helius SDK that Chrome listed as an error.
- 0.11.0: wallet screen = SOL balance with send / receive / go private, then tokens and NFTs tabs; settings with sub-menus (network, security & auto-lock, seed & keys, connected sites).
- 0.10.1: a .ring name can be registered only after a live "is it free?" check, repeated right before payment.
- 0.10.0: NFTs (list, transfer, burn with a typed confirmation); recover SOL by closing empty token accounts.
- 0.9.0: many wallets in one app (new seed, imported seed, single imported private key), "imported" tags, one password.
- 0.8.0: tokens: public list and send; private deposit, send and withdraw.
- 0.7.0: the name Seal Wallet; many accounts from one seed (m/44'/501'/i'/0'); side menu; no horizontal scrolling.
- 0.6.0: sealed auctions and bids, launch shortcut, connect to Solana sites (Wallet Standard) with an approval window.
- 0.4.0: .ring names (check, register, release) and end-to-end encrypted messages.
- 0.3.0: review before every signature: summary, programs, accounts, raw bytes, Explorer inspector link.
- 0.2.0: private wallet on Helius Privacy Rings (balance, receive code, deposit, private send, withdraw with free gas).
- 0.1.0: 24-word seed (256-bit entropy), encrypted vault, password lock, seed and keys shown only after the password, custom RPC for public SOL.
