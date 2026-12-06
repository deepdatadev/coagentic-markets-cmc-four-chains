// Unit tests for the four-chain CMC verdict (lib/cmc-chains/verdict.ts), with Node's built-in test runner.
import { test } from "node:test";
import assert from "node:assert/strict";

const { chainVerdict } = await import("../lib/cmc-chains/verdict.ts");

const RULES = { maxPremiumPct: 1, maxSourceSpreadPct: 1, minExitLiquidityUsd: 50_000, maxReferenceAgeMin: 120, maxDexPriceAgeH: 6, minCoverageLiquidityUsd: 1_000, maxCoverageAgeH: 168 };
const NOW = Date.parse("2026-12-04T15:00:00Z");
const base = {
  cmcPrice: 100.2,
  dexPrice: 100.3,
  dexPriceAt: NOW - 10 * 60_000,
  dexLiquidityUsd: 600_000,
  dexVolume24hUsd: 150_000,
  realPrice: 100,
  referenceAgeMin: 5,
  marketOpen: true,
  marketLabel: "trading",
  hoursToNextOpen: null,
  nowMs: NOW,
};
const v = (over) => chainVerdict("Solana", { ...base, ...over }, RULES);

test("every check passes while the share trades: WATCH", () => {
  const r = v({});
  assert.equal(r.verdict, "WATCH");
  assert.ok(Math.abs(r.premiumPct - 0.3) < 1e-9);
  assert.equal(r.checks.length, 5);
  assert.ok(r.checks.every((c) => c.ok === true));
});

test("share closed, everything else fine: WAIT, naming the last real price", () => {
  const r = v({ marketOpen: false, marketLabel: "closed for the weekend", hoursToNextOpen: 50 });
  assert.equal(r.verdict, "WAIT");
  assert.match(r.reason, /closed for the weekend/);
  assert.match(r.reason, /50\.0h/);
});

test("REFUSE: old DEX price, thin pools, CMC prices apart, too far from the share, no reading", () => {
  assert.equal(v({ dexPriceAt: NOW - 7 * 3_600_000 }).verdict, "REFUSE");
  assert.equal(v({ referenceAgeMin: 500 }).verdict, "REFUSE");
  assert.match(v({ dexLiquidityUsd: 20_000 }).reason, /Too thin/);
  assert.match(v({ cmcPrice: 105 }).reason, /disagree/);
  const far = v({ cmcPrice: 101.6, dexPrice: 101.5 });
  assert.equal(far.verdict, "REFUSE");
  assert.match(far.reason, /\+1\.50% away from the real share on Solana/);
  assert.match(v({ cmcPrice: null }).reason, /missing a reading/);
});

test("no buy or sell wording, no predictions", () => {
  const banned = /\b(buy|buying|bought|sell|selling|sold|will rise|will fall|expects?|moon)\b/i;
  for (const over of [{}, { marketOpen: false, marketLabel: "closed" }, { dexLiquidityUsd: 1 }, { cmcPrice: 120 }, { dexPrice: 150, cmcPrice: 150 }]) {
    const r = v(over);
    assert.doesNotMatch(r.reason, banned);
    for (const c of r.checks) assert.doesNotMatch(`${c.label} ${c.detail}`, banned);
  }
});

test("NO_DATA when CMC doesn't cover the token on that chain, kept apart from REFUSE", () => {
  const none = v({ dexPrice: null, dexPriceAt: NOW - 1900 * 3_600_000, dexLiquidityUsd: 40 });
  assert.equal(none.verdict, "NO_DATA");
  assert.match(none.reason, /no DEX price/);
  assert.match(none.reason, /not a reading of the market/);
  const stale = v({ dexPriceAt: NOW - 100 * 86_400_000, dexLiquidityUsd: 0 });
  assert.equal(stale.verdict, "NO_DATA");
  assert.match(stale.reason, /100 days old/);
  assert.equal(v({ dexLiquidityUsd: 6 }).verdict, "NO_DATA");
  assert.equal(v({ dexLiquidityUsd: null }).verdict, "NO_DATA");
  // covered but a few hours stale, or thin but real pools: still REFUSE
  assert.equal(v({ dexPriceAt: NOW - 7 * 3_600_000 }).verdict, "REFUSE");
  assert.equal(v({ dexLiquidityUsd: 20_000 }).verdict, "REFUSE");
});
