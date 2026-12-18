# Estuary Swap: one interface over nine swap providers

Live demo: https://swap.wontae.net

A self-contained React and TypeScript demo of a crypto swap screen that asks nine swap providers for quotes at once, ranks them by what you actually receive, and refuses to send anything a provider got wrong.

Estuary and all nine provider names are fictional; their logo marks are AI-generated for this demo. Coin logos come from CoinMarketCap and are bundled locally. Prices, balances and APIs are local mocks with simulated latency. Nothing here talks to a real exchange, price feed or chain.

![Quotes ranked by net received](docs/shots/01-quotes.png)

## The problem it demonstrates

Swap aggregators sit between a wallet and providers whose APIs disagree on almost everything, and the money moves on whatever the frontend decides.

- **Different shapes for the same answer.** One provider sends a rate, another an absolute amount. Fees are included or separate, in the input or the output asset. Amounts come as decimal strings, smallest-unit strings or JSON floats. Expiry is a TTL in seconds, a TTL in milliseconds, an ISO timestamp or a unix deadline.
- **Quotes go stale.** Prices move about every 30 seconds, and a slow response for an old amount can arrive after a newer one.
- **The chain moves under you.** Between seeing a quote and confirming, the balance, the ERC-20 allowance and the network fee can all change.
- **Providers break their own spec.** A deposit address on the wrong network, a missing memo or destination tag, or a trade created outside the provider's own limits all lose or strand funds if sent.

## What the demo shows

| Screen | Behavior |
| --- | --- |
| Swap form and quote list | Quotes stream in as each provider answers, ranked by net received after fees, with Best rate and Fastest badges. A provider that does not answer in 5 s shows as unavailable. Pairs with no direct market (XRP to SOL) are routed through USDT and show the two-hop route. |
| Countdown | A 30 s ring with manual refresh. Each refresh aborts the round in flight. |
| Confirm | Re-reads balance, allowance and network fee. Any change is shown old vs. new and must be accepted again. If the router allowance is short, an Approve step is inserted. The confirmed amount is the exact amount the send uses. |
| Pre-send validation | The trade response is checked before anything is signed. A wrong deposit network, a missing memo or tag, an amount outside the provider's limits, or a changed amount each block the send with a specific message and a list of other providers. |
| Insufficient funds | Three causes, three messages: the amount exceeds the balance; the balance covers the amount but not the fee; or the native fee account (ETH for a USDT swap) is too low, shown with its address and balance. |
| Status tracker | Awaiting deposit, exchanging, sending to you, complete. |
| Adapter inspector | The selected provider's raw response next to the normalized `Quote`, plus a request log of rounds, aborts, timeouts, stale drops and blocked trades. |
| Demo controls | Slow one provider (it also ignores cancellation, so its late answer can be seen being dropped), force timeouts or spec violations, arm a gas spike, balance drop or revoked allowance for the next confirm, and switch to a low-ETH wallet. |

Screenshots are in [`docs/shots/`](docs/shots), with a one-minute walkthrough in [`docs/shots/walkthrough.mp4`](docs/shots/walkthrough.mp4).

| | |
| --- | --- |
| ![Confirm with a changed network fee](docs/shots/02-confirm-fee-changed.png) | ![Blocked: wrong deposit network](docs/shots/03-blocked-wrong-network.png) |
| ![Fee account too low](docs/shots/04-fee-account-low.png) | ![Adapter inspector](docs/shots/05-inspector.png) |

## How the adapter layer works

Everything starts from one type, [`Quote`](src/domain/quote.ts). All amounts are `bigint` in the asset's smallest unit, `amountOut` is always net of every provider fee, and `expiresAt` is always epoch milliseconds.

```ts
interface Adapter<RawQuote, RawTrade> {
  info: ProviderInfo;
  normalizeQuote(raw: RawQuote, req: QuoteRequest, receivedAt: number): Quote;
  normalizeTrade(raw: RawTrade, quote: Quote): Trade;
}
```

- Each provider has one file in [`src/providers/adapters/`](src/providers/adapters) holding its raw response types and two pure normalizers. Unit conversion goes through [`src/domain/units.ts`](src/domain/units.ts), so no adapter does float math on money.
- [`connect()`](src/providers/types.ts) pairs an adapter with its API and erases the raw types, so the rest of the app sees nine identical `Provider` objects.
- [`QuoteSession`](src/engine/quoteSession.ts) fans a request out to every provider. Each new request aborts the previous round with `AbortController`. Any response that still arrives for an older round is reported as stale and never applied, which covers providers that ignore cancellation. Per-provider timeouts abort just that request.
- [`quoteRoute()`](src/engine/route.ts) quotes a pair directly when the provider lists it, or chains two quotes through USDT and composes them into one `Quote`.
- The confirm step is pure functions over two wallet snapshots: [`planSwap()` and `diffSnapshots()`](src/domain/confirm.ts) decide the steps, the total fee and what changed, and [`checkFunds()`](src/domain/funds.ts) names the insufficient-funds cause.
- [`findViolation()`](src/domain/validation.ts) checks every normalized trade against the confirmed quote before the send.

The mock provider APIs live in [`src/mock-api/servers.ts`](src/mock-api/servers.ts), the simulated wallet and chain in [`src/mock-api/wallet.ts`](src/mock-api/wallet.ts).

## Run it

Requires Node 20.19+ (or 22.12+) and pnpm.

```sh
pnpm install
pnpm dev        # http://localhost:5173
pnpm test       # Vitest
pnpm build      # type-check and production build
```

To regenerate the screenshots and the video (Playwright's Chromium and ffmpeg at `/opt/homebrew/bin/ffmpeg`):

```sh
pnpm build && node scripts/capture.mjs        # all
node scripts/capture.mjs shots                # screenshots only
node scripts/capture.mjs video                # walkthrough.mp4 only
```

## Tests

[`src/test/`](src/test) covers each adapter's normalization from a fixed raw response, all nine adapters agreeing on units against the mock market, two-hop routing, every violation type being blocked (directly and end to end through the misbehaving provider), stale-response dropping and abort, timeouts, changed balance, fee and allowance on confirm, approval insertion, the exact sent amount, and the three insufficient-funds causes.

---

Demo: mock data, no real funds.

## Deploy

The live demo is a static build served by Cloudflare. `pnpm build` then `npx wrangler deploy` publishes it; `wrangler.jsonc` holds the custom domain.
