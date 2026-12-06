# Working on Seal Wallet (private dev repo)

This is the source of Seal Wallet, the Chrome extension published on https://seal.army/wallet/ (same code as the signed source zip there).
No keys, no server code here: the wallet talks to the public seal.army API (`/api/ring/*`, `/api/msg/*`, `/api/auctions`, `/rpc`, `/spr`) like any user.

## Build
```bash
pnpm install
bash build.sh        # -> dist/ (load unpacked in chrome://extensions) + release zip
```

## Never change (breaks users' funds or messages)
- `KEY_MESSAGE` and the private-wallet derivation in `src/keys.ts`: one changed character gives every user a new, empty private wallet.
- Seed / vault handling in `src/keys.ts` (24 words, SLIP-10 path, scrypt + AES-GCM vault, password gates).
- Message encryption (msgKey / encrypt / decrypt): changing it makes old messages unreadable.
- Fees, minimums, the relayer rules and anything that builds or signs a transaction in `src/ring.ts`.
- `static/manifest.json` permissions and the release files (`seal-army-release-key.pem`, `*.files.sha256`, `zip.cjs`): releases are signed by seal.army only.

## A new app (products, messages, communications)
Reuse `src/keys.ts` (same private wallet as seal.army) and the messenger calls in `src/ring.ts`. A user must get the same private wallet and the same conversations in the new app, the extension and seal.army.

## Handing back
Branch + pull request. We review and test every change; we build, sign and publish releases.
