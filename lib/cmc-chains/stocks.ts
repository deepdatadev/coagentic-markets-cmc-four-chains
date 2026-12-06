// The same six tokenized stocks on four chains, each read from CoinMarketCap (built for CMC's API Hackathon,
// Round 2, Dec 2026). The BNB Chain lane (lib/bnb) already read CMC for the bStocks; what's new here is CMC on
// X Layer, Solana and Robinhood Chain, and the side-by-side view: one stock, four chains, where it's fair food.
//
// Addresses: xStocks from CMC's own listing (/v2/cryptocurrency/info, contract_address per platform, 4 Dec 2026;
// the X Layer NVDAx address matches the Steward basket). Robinhood Tokens from config/wrd-robinhood-mirror.json
// (verified on Robinhood Chain, 21 Sep 2026), each confirmed on CMC DEX. bStocks are lib/bnb's list.

import { BNB_STOCKS } from "../bnb/stocks";

export type ChainId = "bsc" | "xlayer" | "solana" | "robinhood";

export interface Chain {
  id: ChainId;
  name: string;
  /** CMC DEX API `platform` value. X Layer's has a space in it; a wrong value comes back as "system busy". */
  cmcPlatform: string;
  /** Which tokens live there. */
  issuer: string;
  explorer: (address: string) => string;
}

export const CHAINS: Chain[] = [
  { id: "bsc", name: "BNB Chain", cmcPlatform: "bsc", issuer: "bStocks", explorer: (a) => `https://bscscan.com/token/${a}` },
  { id: "xlayer", name: "X Layer", cmcPlatform: "X Layer", issuer: "xStocks", explorer: (a) => `https://www.oklink.com/x-layer/token/${a}` },
  { id: "solana", name: "Solana", cmcPlatform: "solana", issuer: "xStocks", explorer: (a) => `https://solscan.io/token/${a}` },
  { id: "robinhood", name: "Robinhood Chain", cmcPlatform: "robinhood", issuer: "Robinhood Tokens", explorer: (a) => `https://explorer.chain.robinhood.com/token/${a}` },
];

export interface ChainStock {
  /** The real share's ticker. */
  ticker: string;
  name: string;
  /** Token address on each chain (the symbol there comes back from CMC). */
  tokens: Record<ChainId, string>;
}

const bnb = (ticker: string) => BNB_STOCKS.find((s) => s.ticker === ticker)!.token;

export const CHAIN_STOCKS: ChainStock[] = [
  {
    ticker: "NVDA",
    name: "NVIDIA",
    tokens: {
      bsc: bnb("NVDA"),
      xlayer: "0xc845b2894dbddd03858fd2d643b4ef725fe0849d",
      solana: "Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh",
      robinhood: "0xd0601ce157db5bdc3162bbac2a2c8af5320d9eec",
    },
  },
  {
    ticker: "TSLA",
    name: "Tesla",
    tokens: {
      bsc: bnb("TSLA"),
      xlayer: "0x8ad3c73f833d3f9a523ab01476625f269aeb7cf0",
      solana: "XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB",
      robinhood: "0x322f0929c4625ed5bad873c95208d54e1c003b2d",
    },
  },
  {
    ticker: "AAPL",
    name: "Apple",
    tokens: {
      bsc: bnb("AAPL"),
      xlayer: "0x9d275685dc284c8eb1c79f6aba7a63dc75ec890a",
      solana: "XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp",
      robinhood: "0xaf3d76f1834a1d425780943c99ea8a608f8a93f9",
    },
  },
  {
    ticker: "MSTR",
    name: "Strategy",
    tokens: {
      bsc: bnb("MSTR"),
      xlayer: "0xae2f842ef90c0d5213259ab82639d5bbf649b08e",
      solana: "XsP7xzNPvEHS1m6qfanPUGjNmdnmsLKEoNAnHjdxxyZ",
      robinhood: "0xec262a75e413fafd0df80480274532c79d42da09",
    },
  },
  {
    ticker: "CRCL",
    name: "Circle",
    tokens: {
      bsc: bnb("CRCL"),
      xlayer: "0xfebded1b0986a8ee107f5ab1a1c5a813491deceb",
      solana: "XsueG8BtpquVJX9LVLLEGuViXUungE6WmK5YZ3p3bd1",
      robinhood: "0xdf0992e440dd0be65bd8439b609d6d4366bf1cb5",
    },
  },
  {
    ticker: "SPCX",
    name: "SpaceX",
    tokens: {
      bsc: bnb("SPCX"),
      xlayer: "0x68fa48b1c2fe52b3d776e1953e0e782b5044ce28",
      solana: "Xs3oZwbHvqis4NYcf4YKWmEia2eC84wSiVrcYcTqpH8",
      robinhood: "0x4a0e65a3eccec6dbe60ae065f2e7bb85fae35eea",
    },
  },
];

/** The last DEX trade older than this is old food (a quiet pool can go hours without one). */
export const MAX_DEX_PRICE_AGE_H = 6;
