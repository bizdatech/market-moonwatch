// lovable-skill: expo-backend-api@14. Generated from src/routes/api/public/ by `bun run gen:api`; do not edit.
import { api, setTokenProvider } from "./lovable-api";
import { getAccessToken } from "./api-auth";

export { ApiError } from "./lovable-api";

setTokenProvider(getAccessToken);

// An enum value in a response that this build was not generated with reaches screens as this literal.
export const UNKNOWN_ENUM_VALUE = "__unknown__";

interface EnumShape {
  enum?: unknown[];
  props?: Record<string, EnumShape>;
  items?: EnumShape;
  anyOf?: Record<string, EnumShape>;
}

function _knownEnums(value: unknown, shape: EnumShape): unknown {
  if (shape.enum) return shape.enum.includes(value) ? value : UNKNOWN_ENUM_VALUE;
  if (shape.anyOf) {
    const branch = shape.anyOf[value === null ? "null" : Array.isArray(value) ? "array" : typeof value];
    return branch ? _knownEnums(value, branch) : value;
  }
  if (Array.isArray(value)) {
    const items = shape.items;
    return items ? value.map((item) => _knownEnums(item, items)) : value;
  }
  if (value !== null && typeof value === "object" && shape.props) {
    const record = value as Record<string, unknown>;
    for (const [key, prop] of Object.entries(shape.props)) {
      if (Object.prototype.hasOwnProperty.call(record, key)) record[key] = _knownEnums(record[key], prop);
    }
  }
  return value;
}

export interface GetCandlesInput {
  symbol: string;
  mode: "stocks" | "crypto";
  tf: "15m" | "1h" | "4h" | "1d";
  pivLen?: number;
}
export interface GetCandlesOutput {
  symbol: string;
  mode: "stocks" | "crypto" | "__unknown__";
  tf: "15m" | "1h" | "4h" | "1d" | "__unknown__";
  pivLen: number;
  feed: string;
  price: number;
  change: number;
  trend: "UPTREND" | "DOWNTREND" | "__unknown__";
  buyLevel: number;
  sellLevel: number;
  midLast: number;
  vwapLast: number | null;
  bars: {
    time: number;
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
  }[];
  mid: {
    time: number;
    value: number;
    rising: boolean;
  }[];
  upper: {
    time: number;
    value: number;
  }[];
  lower: {
    time: number;
    value: number;
  }[];
  vwap: {
    time: number;
    value: number;
  }[];
  signals: {
    time: number;
    price: number;
    text: string;
    kind: "up" | "down" | "gold" | "__unknown__";
    pos: "above" | "below" | "__unknown__";
  }[];
  stats: {
    buy: {
      total: number;
      wins: number;
      losses: number;
      open: number;
      winRate: number;
      avgMove: number;
    };
    buyDiv: {
      total: number;
      wins: number;
      losses: number;
      open: number;
      winRate: number;
      avgMove: number;
    };
    sell: {
      total: number;
      wins: number;
      losses: number;
      open: number;
      winRate: number;
      avgMove: number;
    };
    target: number;
    lookahead: number;
  };
}
export function getCandles(input: GetCandlesInput): Promise<GetCandlesOutput> {
  return api.get<GetCandlesOutput>(`/api/public/candles` + "?input=" + encodeURIComponent(JSON.stringify(input))).then((data) => _knownEnums(data, {"props":{"mode":{"enum":["stocks","crypto"]},"tf":{"enum":["15m","1h","4h","1d"]},"trend":{"enum":["UPTREND","DOWNTREND"]},"signals":{"items":{"props":{"kind":{"enum":["up","down","gold"]},"pos":{"enum":["above","below"]}}}}}}) as GetCandlesOutput);
}

export interface GetPriceFlowOutput {
  at: number;
  rows: {
    s: string;
    sector: string;
    prev: number;
    t: number[];
    c: (number | null)[];
  }[];
  crypto: {
    symbol: string;
    price: number;
    pct: number;
    spark: number[];
  }[];
}
export function getPriceFlow(): Promise<GetPriceFlowOutput> {
  return api.get<GetPriceFlowOutput>(`/api/public/flow`);
}

export interface GetWatchlistQuotesInput {
  mode: "stocks" | "crypto";
  /**
   * @minItems 1
   * @maxItems 24
   */
  symbols: string[];
}
export interface GetWatchlistQuotesOutput {
  at: number;
  quotes: {
    symbol: string;
    price: number;
    pct: number;
    spark: number[];
  }[];
}
export function getWatchlistQuotes(input: GetWatchlistQuotesInput): Promise<GetWatchlistQuotesOutput> {
  return api.get<GetWatchlistQuotesOutput>(`/api/public/quotes` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}
