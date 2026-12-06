# CoAgentic Markets: Four-Chain Fair Price

**One tokenized stock, four chains, read through CoinMarketCap.** Is NVDA fairly priced right now on BNB Chain, X Layer, Solana or Robinhood Chain?

Built for the **CoinMarketCap API Hackathon, Round 2** (December 2026) by **CoAgentic Catfooding**, the team behind Catfooding, winner of the CoinMarketCap × Atlas track at BNB Hack Bangkok (Nov 2026). It runs on the CoAgentic Markets engine.

**Live page:** https://coagentic.markets/research/chains

**Live JSON:** https://tv.coagentic.markets/api/public/cmc-chains (public, no key needed, refreshed every minute)

## What it does

For six tokenized stocks (NVDA, TSLA, AAPL, MSTR, CRCL, SPCX) on four chains:

| Chain | Issuer |
|---|---|
| BNB Chain | bStocks |
| X Layer | xStocks |
| Solana | xStocks |
| Robinhood Chain | Robinhood stock tokens |

it reads from CoinMarketCap:

- the **CMC quote** for the token (Pro API, `/v2/cryptocurrency/quotes/latest`);
- the **DEX price, pool liquidity and 24h volume on that chain** (DEX API, `/v1/dex/token`).

It then checks each token against the real share price and US market hours and gives a verdict per stock, per chain:

- **REFUSE:** priced too far from the real share, the CMC prices disagree, too little liquidity to get out, or a reading is missing or stale.
- **WAIT:** every check passes, but the real share isn't trading (nights, weekends, holidays), so a fair price can't be proven yet.
- **WATCH:** fairly priced, the CMC prices agree, and there is enough liquidity to get out.
- **NO_DATA:** CoinMarketCap has no live DEX coverage of the token on that chain (no DEX price, a DEX price over 7 days old, or under $1k in pools). A gap in the data, kept apart from REFUSE so it never reads as a market call.

Each stock also carries `fairOn` (the chains where it reads WATCH) and `closest` (the chain priced nearest the real share). Each verdict lists its checks, so a reader can see why.

These are checks, not advice. Nothing here trades.

## Who it's for

Agents and builders who need to know, before acting, whether a tokenized stock's on-chain price can be trusted, and on which chain. Catfooding is a client of the same engine: its Catgents read these verdicts.

## What is new for this hackathon

Everything under `lib/cmc-chains/`, `app/api/public/cmc-chains/` and `tests/` was written for Round 2:

- `lib/cmc-chains/stocks.ts`: the six stocks and their token addresses on all four chains, and each chain's CMC DEX platform.
- `lib/cmc-chains/snapshot.ts`: the CMC reads (quotes plus DEX per chain), cached 5–15 minutes, and the side-by-side result.
- `lib/cmc-chains/verdict.ts`: the per-chain verdict. Pure, with no imports: readings in, verdict out.
- `app/api/public/cmc-chains/route.ts`: the public endpoint (Next.js route).
- `tests/cmc-chains-verdict.test.mjs`: tests for the verdict.

Reused from the BNB Chain lane we built for BNB Hack Bangkok (already public in Catfooding's repo), with small changes:

- `lib/bnb/sources.ts`: the CMC client with its call log, and the real-share reader;
- `lib/bnb/stocks.ts`: the shared thresholds and the bStock list;
- `lib/bnb/verdict.ts`: the shared state labels;
- `lib/bnb/calls.ts`: the public call log (every real CMC call is logged at `/api/public/bnb/calls`).

## Data sources

- **CoinMarketCap** for every token price, DEX price, liquidity and volume.
- **The real share price and US market hours** come from CoAgentic Markets' own feed, read from a state file (`data/wrd-state-xlayer.json`) produced by a separate service. It isn't included here, so running this outside our server returns verdicts without a real-share reference.

## Known gap: X Layer

CoinMarketCap's DEX data has almost nothing for X Layer: close to $0 liquidity and old or missing prices. So every X Layer stock reads **NO_DATA**: a gap in CMC's coverage, not a reading of the market. Our own X Layer reads, through OKX's onchain data, show live pools and prices for the same tokens (for example MSTRx with about $580k in pools). We'd like to see CMC's DEX coverage of X Layer grow.

## Run the tests

```
npm test        # Node 22.6 or later
```

## Keys

`CMC_API_KEY` is read from the environment only (see `.env.example`). No key is in this repo or in any response.
