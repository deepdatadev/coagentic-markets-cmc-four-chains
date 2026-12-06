// GET /api/public/cmc-chains: one stock, four chains, from CoinMarketCap. For NVDA, TSLA, AAPL, MSTR, CRCL and
// SPCX on BNB Chain (bStocks), X Layer and Solana (xStocks) and Robinhood Chain (Robinhood Tokens): the CMC quote,
// the CMC DEX price, pool liquidity and 24h volume on that chain, checked against the real share and US market
// hours, with a verdict per chain (REFUSE / WAIT / WATCH). Built for CMC's API Hackathon, Round 2 (Dec 2026).
// Every CMC call shows in /api/public/bnb/calls. Read-only, no keys in the response, no trading.
import { takeChainsSnapshot } from "@/lib/cmc-chains/snapshot";

export const dynamic = "force-dynamic";

/** One build per minute however many views; the CMC reads underneath are kept 5–15 minutes. */
const FRESH_MS = 60_000;
let cached: { at: number; body: Promise<unknown> } | null = null;

export async function GET() {
  if (!cached || Date.now() - cached.at > FRESH_MS) {
    const body = takeChainsSnapshot();
    cached = { at: Date.now(), body };
    body.catch(() => {
      if (cached?.body === body) cached = null;
    });
  }
  return Response.json(await cached.body, {
    headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120", "Access-Control-Allow-Origin": "*" },
  });
}
