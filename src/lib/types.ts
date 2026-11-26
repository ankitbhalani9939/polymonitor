// Shared client/server types for the spread terminal

export type Coin = "BTC" | "ETH";
export type Outcome = "Up" | "Down";
export type Direction = "A" | "B";

export interface Quote {
  bid: number | null;
  ask: number | null;
}

export interface MarketQuotes {
  up: Quote;
  down: Quote;
}

export interface SpreadLeg {
  coin: Coin;
  outcome: Outcome;
  price: number | null; // ask cost in $
  tokenId: string;
}

export interface SpreadSnapshot {
  direction: Direction;
  cost: number | null; // sum of leg asks
  edge: number | null; // threshold - cost (positive = inside target)
  signal: boolean;
  legs: SpreadLeg[];
}

export interface AlertRow {
  id: number;
  tsMs: number;
  timeframe: number;
  candleStart: number;
  direction: Direction;
  combined: number;
  btcPrice: number;
  ethPrice: number;
  threshold: number;
  acted: boolean;
  tradeId: number | null;
}

export interface PositionLeg {
  coin: Coin;
  outcome: Outcome;
  tokenId: string;
  price: number;
  shares: number; // identical on both legs
  costUsd: number; // shares × price
}

export interface PositionRow {
  id: number;
  createdTsMs: number;
  timeframe: number;
  candleStart: number;
  candleEnd: number;
  direction: Direction;
  mode: "paper" | "live" | string;
  source: "auto" | "manual" | string;
  status: "open" | "settled" | "closed" | "error" | string;
  legs: PositionLeg[];
  stakeTotal: number;
  payout: number | null;
  pnl: number | null;
  note: string | null;
  mark: number | null; // current exit value for open positions
  unrealized: number | null;
}

export interface TickPoint {
  t: number; // ms
  tf: number; // timeframe
  c: number; // candleStart
  a: number | null;
  b: number | null;
}

export interface ScheduleSlot {
  id: number;
  timeframe: number;
  minuteOfDay: number;
  enabled: boolean;
}

export type OrderTypeOption = "FOK" | "FAK";

export interface SettingsDto {
  timeframe: number;
  threshold: number;
  autoTrade: boolean;
  tradeSize: number; // shares per leg — both legs buy this many shares
  mode: "paper" | "live";
  orderType: OrderTypeOption;
  fakSlippage: number; // allowed slippage in cents (e.g. 0.03)
  liveConfigured: boolean;
}

export interface TimeframeSnapshot {
  candle: { start: number; end: number; label: string };
  settings: SettingsDto;
  schedule: ScheduleSlot[];
  markets: {
    BTC: { slug: string; quotes: MarketQuotes; upTokenId: string; downTokenId: string } | null;
    ETH: { slug: string; quotes: MarketQuotes; upTokenId: string; downTokenId: string } | null;
  };
  spreads: { A: SpreadSnapshot; B: SpreadSnapshot };
  history: TickPoint[];
  alerts: AlertRow[];
  positions: PositionRow[];
  stats: {
    realizedPnl: number;
    wins: number;
    losses: number;
    closedCount: number;
    openCount: number;
    signalsAll: number;
  };
}

export interface Snapshot {
  serverNow: number;
  stale: boolean;
  feedError: string | null;
  backgroundRunning: boolean; // true when server-side tick loop is active
  wsTokens: string[];
  timeframes: {
    [key: number]: TimeframeSnapshot;
  };
}
