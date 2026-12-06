// The cat's verdict on one stock on one chain, from CoinMarketCap alone. Pure: readings and rules in, verdict out
// (no imports, so the tests run it with plain Node). The same verdicts and lines as the BNB lane (lib/bnb/verdict.ts),
// with CMC's two prices in place of the oracle: the CMC quote and the CMC DEX price on that chain.
//   REFUSE: a reading is old or missing, the two CMC prices disagree, the pools are too thin, or the price on this
//           chain is too far from the real share;
//   WAIT:   every check passes but the real share isn't trading, so a fair price can't be proven;
//   WATCH:  every check passes.
//   NO_DATA: CoinMarketCap has no live DEX coverage of this token on this chain (no DEX price, a DEX price older
//           than the coverage limit, or pools under the coverage floor). A gap in the data, not a reading of the
//           market, so it's kept apart from REFUSE.

export type ChainVerdict = "REFUSE" | "WAIT" | "WATCH" | "NO_DATA";

export interface Rules {
  maxPremiumPct: number;
  maxSourceSpreadPct: number;
  minExitLiquidityUsd: number;
  maxReferenceAgeMin: number;
  maxDexPriceAgeH: number;
  /** Below this much in pools, CMC isn't really covering the token on that chain. */
  minCoverageLiquidityUsd: number;
  /** A DEX price older than this means CMC has stopped tracking the token there. */
  maxCoverageAgeH: number;
}

export interface ChainReadings {
  /** CMC quote for this token (CEX + DEX aggregate). */
  cmcPrice: number | null;
  /** CMC DEX price on this chain. */
  dexPrice: number | null;
  /** When the DEX price was last set (ms). */
  dexPriceAt: number | null;
  dexLiquidityUsd: number | null;
  dexVolume24hUsd: number | null;
  realPrice: number | null;
  referenceAgeMin: number | null;
  marketOpen: boolean;
  /** "closed for the weekend" etc., when it isn't open. */
  marketLabel: string;
  hoursToNextOpen: number | null;
  nowMs: number;
}

export interface Check {
  label: string;
  /** null = no reading (counts as not passed). */
  ok: boolean | null;
  detail: string;
  source: string;
}

export interface ChainVerdictOut {
  verdict: ChainVerdict;
  reason: string;
  /** DEX price on this chain vs the real share, in percent. */
  premiumPct: number | null;
  /** CMC quote vs CMC DEX, in percent. */
  sourceSpreadPct: number | null;
  checks: Check[];
}

const pct = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`;
const usd = (v: number) => (v >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : v >= 1000 ? `$${Math.round(v / 1000)}k` : `$${Math.round(v)}`);

export function chainVerdict(chainName: string, r: ChainReadings, rules: Rules): ChainVerdictOut {
  const dexAgeH = r.dexPriceAt == null ? null : (r.nowMs - r.dexPriceAt) / 3_600_000;
  const premiumPct = r.dexPrice != null && r.realPrice ? (r.dexPrice / r.realPrice - 1) * 100 : null;
  const sourceSpreadPct =
    r.cmcPrice != null && r.dexPrice != null && r.cmcPrice > 0 && r.dexPrice > 0
      ? ((Math.max(r.cmcPrice, r.dexPrice) - Math.min(r.cmcPrice, r.dexPrice)) / Math.min(r.cmcPrice, r.dexPrice)) * 100
      : null;

  const fresh =
    dexAgeH != null && dexAgeH <= rules.maxDexPriceAgeH && r.referenceAgeMin != null && r.referenceAgeMin <= rules.maxReferenceAgeMin;
  const agree = sourceSpreadPct == null ? null : sourceSpreadPct <= rules.maxSourceSpreadPct;
  const liquid = r.dexLiquidityUsd == null ? null : r.dexLiquidityUsd >= rules.minExitLiquidityUsd;
  const fair = premiumPct == null ? null : Math.abs(premiumPct) <= rules.maxPremiumPct;
  const vs = r.marketOpen ? "the real share" : "the last real price";

  const checks: Check[] = [
    {
      label: "Readings are fresh",
      ok: dexAgeH == null || r.referenceAgeMin == null ? null : fresh,
      detail:
        dexAgeH == null
          ? `no DEX price on ${chainName}`
          : `last DEX price ${dexAgeH < 1 ? `${Math.round(dexAgeH * 60)} min` : `${dexAgeH.toFixed(1)}h`} old (limit ${rules.maxDexPriceAgeH}h) · real share ${r.referenceAgeMin ?? "?"} min old`,
      source: "CMC DEX · CoAgentic",
    },
    {
      label: "CMC prices agree",
      ok: agree,
      detail: sourceSpreadPct == null ? "only one CMC price" : `quote and ${chainName} DEX within ${sourceSpreadPct.toFixed(2)}% (limit ${rules.maxSourceSpreadPct}%)`,
      source: "CMC quote · CMC DEX",
    },
    {
      label: "Exit liquidity",
      ok: liquid,
      detail:
        r.dexLiquidityUsd == null
          ? "no pool reading"
          : `${usd(r.dexLiquidityUsd)} in ${chainName} pools (min ${usd(rules.minExitLiquidityUsd)})${r.dexVolume24hUsd != null ? ` · ${usd(r.dexVolume24hUsd)} traded 24h` : ""}`,
      source: "CMC DEX",
    },
    {
      label: "Price is fair",
      ok: fair,
      detail: premiumPct == null ? "no real share price" : `${pct(premiumPct)} vs ${vs} (limit ±${rules.maxPremiumPct}%)`,
      source: "CMC DEX vs CoAgentic",
    },
    {
      label: "Fair price provable",
      ok: r.marketOpen,
      detail: r.marketOpen ? "real share is trading now" : `real share ${r.marketLabel}; the token trades 24/7`,
      source: "CoAgentic market hours",
    },
  ];

  const out = (verdict: ChainVerdict, reason: string): ChainVerdictOut => ({ verdict, reason, premiumPct, sourceSpreadPct, checks });

  const covered =
    r.dexPrice != null &&
    dexAgeH != null &&
    dexAgeH <= rules.maxCoverageAgeH &&
    r.dexLiquidityUsd != null &&
    r.dexLiquidityUsd >= rules.minCoverageLiquidityUsd;
  if (!covered) {
    const why =
      r.dexPrice == null
        ? "no DEX price"
        : dexAgeH != null && dexAgeH > rules.maxCoverageAgeH
          ? `a DEX price ${Math.round(dexAgeH / 24)} days old`
          : `${r.dexLiquidityUsd == null ? "no pool reading" : `${usd(r.dexLiquidityUsd)} in pools`}`;
    return out("NO_DATA", `CoinMarketCap has no live DEX coverage of this token on ${chainName} (${why}). A gap in the data, not a reading of the market.`);
  }
  if (!fresh) return out("REFUSE", "A reading is old or missing. Not eating old food.");
  if (agree === false) return out("REFUSE", `CMC's quote and the ${chainName} pools disagree by ${sourceSpreadPct!.toFixed(2)}%. Nobody can say what it's worth.`);
  if (liquid === false) return out("REFUSE", `Only ${usd(r.dexLiquidityUsd!)} in the ${chainName} pools. Too thin to get out.`);
  if (fair === false) return out("REFUSE", `Priced ${pct(premiumPct!)} away from ${vs} on ${chainName}. Not fair food.`);
  if (agree == null || liquid == null || fair == null) return out("REFUSE", "A check is missing a reading. No proof, no bite.");
  if (!r.marketOpen) {
    const next = r.hoursToNextOpen != null ? ` Next live reference in ${r.hoursToNextOpen.toFixed(1)}h.` : "";
    return out("WAIT", `Trades 24/7, but the real share is ${r.marketLabel}, so a fair price can't be proven yet. Now ${pct(premiumPct!)} from the last real price.${next}`);
  }
  return out("WATCH", `Fairly priced on ${chainName} (${pct(premiumPct!)}), CMC prices agree, enough liquidity to get out. Fair food.`);
}
