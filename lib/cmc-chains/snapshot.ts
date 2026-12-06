import { cmc, num, readReference } from "../bnb/sources";
import { MAX_PREMIUM_PCT, MAX_REFERENCE_AGE_MIN, MAX_SOURCE_SPREAD_PCT, MIN_EXIT_LIQUIDITY_USD } from "../bnb/stocks";
import { STATE_LABEL } from "../bnb/verdict";
import { CHAINS, CHAIN_STOCKS, MAX_DEX_PRICE_AGE_H, type Chain, type ChainId } from "./stocks";
import { chainVerdict, type ChainReadings, type ChainVerdict, type ChainVerdictOut, type Rules } from "./verdict";

// One stock, four chains, all from CoinMarketCap: for each stock and chain, CMC DEX (price, pool liquidity, 24h
// volume on that chain) and the CMC quote, checked against the real share and US market hours. Every CMC call
// goes through the BNB lane's client, so it shows in the public call log (/api/public/bnb/calls).

/** Reads on X Layer, Solana and Robinhood Chain are kept 15 minutes (BNB Chain shares the lane's 5-minute reads). */
const CHAIN_TTL_S = 900;

export const RULES: Rules = {
  maxPremiumPct: MAX_PREMIUM_PCT,
  maxSourceSpreadPct: MAX_SOURCE_SPREAD_PCT,
  minExitLiquidityUsd: MIN_EXIT_LIQUIDITY_USD,
  maxReferenceAgeMin: MAX_REFERENCE_AGE_MIN,
  maxDexPriceAgeH: MAX_DEX_PRICE_AGE_H,
  minCoverageLiquidityUsd: 1_000,
  maxCoverageAgeH: 7 * 24,
};

export interface ChainCell extends ChainVerdictOut {
  chain: ChainId;
  chainName: string;
  issuer: string;
  /** The token's symbol on that chain, as CMC names it. */
  symbol: string | null;
  address: string;
  cmcId: number | null;
  readings: ChainReadings;
  links: { token: string; cmc: string | null };
}

export interface StockRow {
  ticker: string;
  name: string;
  realPrice: number | null;
  chains: ChainCell[];
  /** Chains where it's fair food right now (WATCH). */
  fairOn: string[];
  /** Where it's closest to the real share, among chains with enough liquidity. */
  closest: { chain: string; premiumPct: number } | null;
}

export interface ChainsSnapshot {
  ok: boolean;
  observedAt: string;
  source: string;
  session: Awaited<ReturnType<typeof readReference>>["session"] & { label: string };
  rules: Rules;
  chains: { id: ChainId; name: string; issuer: string; counts: Partial<Record<ChainVerdict, number>> }[];
  stocks: StockRow[];
  errors: string[];
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;
const usd = (v: number | null) => (v == null ? "n/a" : v >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `$${(v / 1e3).toFixed(1)}k` : `$${v.toFixed(2)}`);

/** The last good answer per call, so one failed call (a rate limit) doesn't blank a cell that read fine before. */
const lastGood = new Map<string, Json>();

async function dexRead(chain: Chain, address: string, key: string, errors: string[]): Promise<Json | null> {
  const path = `/v1/dex/token?address=${address}&platform=${encodeURIComponent(chain.cmcPlatform)}`;
  try {
    const body = await cmc(
      path,
      key,
      "CoinMarketCap DEX",
      (b) => `${b?.data?.sym ?? "?"} pools on ${chain.name} · ${usd(num(b?.data?.p))} · liquidity ${usd(num(b?.data?.liqUsd))}`,
      (b) => {
        const d = b?.data ?? {};
        const day = Array.isArray(d.sts) ? d.sts.find((x: { tp?: string }) => x?.tp === "24h") : null;
        return [`${d.sym ?? "?"} on ${chain.name}  DEX ${usd(num(d.p))}  · liquidity ${usd(num(d.liqUsd))}  · 24h volume ${usd(num(day?.vu))}`];
      },
      chain.id === "bsc" ? undefined : CHAIN_TTL_S,
    );
    if (!body?.data) throw new Error(body?.status?.error_message ?? "no data");
    lastGood.set(path, body);
    return body;
  } catch (e) {
    errors.push(`${chain.name} ${address.slice(0, 8)}…: ${e instanceof Error ? e.message.split("\n")[0].slice(0, 80) : "failed"}`);
    return lastGood.get(path) ?? null;
  }
}

export async function takeChainsSnapshot(): Promise<ChainsSnapshot> {
  const key = process.env.CMC_API_KEY;
  const errors: string[] = [];
  const ref = await readReference();
  const nowMs = Date.now();
  const referenceAgeMin = ref.observedAt ? Math.round((nowMs - Date.parse(ref.observedAt)) / 60000) : null;
  const marketLabel = ref.session.anchored ? "trading" : (STATE_LABEL[ref.session.state ?? ""] ?? "not trading");

  // 1. CMC DEX: every stock on every chain.
  const dex = new Map<string, Json | null>();
  if (key) {
    await Promise.all(
      CHAIN_STOCKS.flatMap((s) =>
        CHAINS.map(async (c) => dex.set(`${s.ticker}:${c.id}`, (await dexRead(c, s.tokens[c.id], key, errors))?.data ?? null)),
      ),
    );
  } else errors.push("CMC_API_KEY is not set");

  // 2. CMC quotes for every token CMC DEX named (one call).
  const ids = [...new Set([...dex.values()].map((d) => num(d?.cid)).filter((n): n is number => n != null))].sort((a, b) => a - b);
  let quotes: Json = {};
  if (key && ids.length) {
    const path = `/v2/cryptocurrency/quotes/latest?id=${ids.join(",")}`;
    try {
      const body = await cmc(path, key, "CoinMarketCap Pro", (b) => `${Object.keys(b?.data ?? {}).length} tokens on 4 chains`, undefined, CHAIN_TTL_S);
      lastGood.set(path, body);
      quotes = body?.data ?? {};
    } catch (e) {
      errors.push(`quotes: ${e instanceof Error ? e.message.split("\n")[0].slice(0, 80) : "failed"}`);
      quotes = lastGood.get(path)?.data ?? {};
    }
  }

  const stocks: StockRow[] = CHAIN_STOCKS.map((s) => {
    const realPrice = ref.prices[s.ticker] ?? null;
    const chains: ChainCell[] = CHAINS.map((c) => {
      const d = dex.get(`${s.ticker}:${c.id}`) ?? null;
      const cmcId = num(d?.cid);
      const day = Array.isArray(d?.sts) ? d.sts.find((x: { tp?: string }) => x?.tp === "24h") : null;
      const readings: ChainReadings = {
        cmcPrice: cmcId != null ? num(quotes?.[String(cmcId)]?.quote?.USD?.price) : null,
        dexPrice: num(d?.p),
        dexPriceAt: num(d?.pt),
        dexLiquidityUsd: num(d?.liqUsd),
        dexVolume24hUsd: num(day?.vu),
        realPrice,
        referenceAgeMin,
        marketOpen: ref.session.anchored,
        marketLabel,
        hoursToNextOpen: ref.session.hoursToNextOpen,
        nowMs,
      };
      return {
        chain: c.id,
        chainName: c.name,
        issuer: c.issuer,
        symbol: typeof d?.sym === "string" ? d.sym : null,
        address: s.tokens[c.id],
        cmcId,
        readings,
        ...chainVerdict(c.name, readings, RULES),
        links: { token: c.explorer(s.tokens[c.id]), cmc: cmcId != null ? `https://coinmarketcap.com/currencies/${cmcId}/` : null },
      };
    });
    const liquid = chains.filter((x) => x.premiumPct != null && (x.readings.dexLiquidityUsd ?? 0) >= RULES.minExitLiquidityUsd);
    const best = liquid.sort((a, b) => Math.abs(a.premiumPct!) - Math.abs(b.premiumPct!))[0];
    return {
      ticker: s.ticker,
      name: s.name,
      realPrice,
      chains: CHAINS.map((c) => chains.find((x) => x.chain === c.id)!),
      fairOn: chains.filter((x) => x.verdict === "WATCH").map((x) => x.chainName),
      closest: best ? { chain: best.chainName, premiumPct: best.premiumPct! } : null,
    };
  });

  const chains = CHAINS.map((c) => {
    const counts: Partial<Record<ChainVerdict, number>> = {};
    for (const s of stocks) {
      const v = s.chains.find((x) => x.chain === c.id)!.verdict;
      counts[v] = (counts[v] ?? 0) + 1;
    }
    return { id: c.id, name: c.name, issuer: c.issuer, counts };
  });

  return {
    ok: dex.size > 0 && [...dex.values()].some(Boolean),
    observedAt: new Date(nowMs).toISOString(),
    source: "CoinMarketCap Pro API (quotes) and DEX API (price, pools, volume) on BNB Chain, X Layer, Solana and Robinhood Chain; real share and market hours from CoAgentic Markets",
    session: { ...ref.session, label: marketLabel },
    rules: RULES,
    chains,
    stocks,
    errors,
  };
}
