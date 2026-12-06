import { promises as fs } from "fs";
import path from "path";

// The BNB lane's call log: every real request the engine makes upstream (CoinMarketCap, Atlas's API, Atlas's
// feed on BNB Chain, the CatVerdicts recording), newest first. It's what "show working data calls" means: the
// page streams it, and each on-chain line links to BscScan. Endpoints only, never a key. Reads served from the
// engine's own cache aren't upstream calls, so they aren't logged.

export type CallSource = "cmc" | "cmc-dex" | "atlas-api" | "atlas-onchain" | "bsc-testnet";

export interface DataCall {
  at: string;
  source: CallSource;
  /** Who was called, in words ("CoinMarketCap Pro"). */
  provider: string;
  /** The endpoint or contract call, with no key in it. */
  endpoint: string;
  ok: boolean;
  /** HTTP status, when there is one. */
  status: number | null;
  ms: number;
  /** One line of what came back ("6 tokens · TSLAB $150.92"), or the error. */
  detail: string;
  /** The values it returned, one line each (per token or feed), so a reader sees the data itself. */
  items?: string[];
  /** BscScan (or the provider's page) for this call, when there is one. */
  link?: string;
}

/** The four-chain view adds up to 18 DEX calls a refresh, so the log keeps more. */
const MAX = 160;
const FILE = path.join(process.cwd(), "data/bnb-calls.json");
let loading: Promise<DataCall[]> | null = null;
let saving: Promise<void> = Promise.resolve();

/** One shared log, loaded once (parallel callers wait for the same load). */
function load(): Promise<DataCall[]> {
  loading ??= fs
    .readFile(FILE, "utf8")
    .then((t) => {
      const raw = JSON.parse(t);
      return Array.isArray(raw) ? (raw.slice(0, MAX) as DataCall[]) : [];
    })
    .catch(() => []);
  return loading;
}

/** Add calls to the log (kept in memory and in data/bnb-calls.json, so a restart keeps the history). */
export async function logCalls(...calls: DataCall[]): Promise<void> {
  if (!calls.length) return;
  const l = await load();
  l.unshift(...calls.sort((a, b) => b.at.localeCompare(a.at)));
  l.length = Math.min(l.length, MAX);
  const snapshot = JSON.stringify(l);
  saving = saving.then(() => fs.writeFile(FILE, snapshot).catch(() => undefined));
}

export async function readCalls(limit = 50): Promise<DataCall[]> {
  return (await load()).slice(0, limit);
}

/** Time a call and log it; the caller describes the result (or the error). */
export async function timed<T>(
  base: Omit<DataCall, "at" | "ok" | "status" | "ms" | "detail" | "items">,
  run: () => Promise<{ value: T; status?: number | null; detail: string; items?: string[]; link?: string }>,
): Promise<T> {
  const at = new Date().toISOString();
  const t0 = Date.now();
  try {
    const r = await run();
    void logCalls({ ...base, at, ok: true, status: r.status ?? null, ms: Date.now() - t0, detail: r.detail, items: r.items, link: r.link ?? base.link });
    return r.value;
  } catch (e) {
    const status = (e as { status?: number })?.status ?? null;
    // Public log: the first line only, with any URL removed (a keyed RPC address must never show up here).
    const msg = e instanceof Error ? e.message.split("\n")[0].replace(/https?:\/\/\S+/g, "[url]").slice(0, 140) : "failed";
    void logCalls({ ...base, at, ok: false, status, ms: Date.now() - t0, detail: msg });
    throw e;
  }
}
