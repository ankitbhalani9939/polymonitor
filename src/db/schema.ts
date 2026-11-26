import {
  pgTable,
  serial,
  integer,
  bigint,
  text,
  boolean,
  numeric,
  timestamp,
  jsonb,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export type TradeLeg = {
  coin: "BTC" | "ETH";
  outcome: "Up" | "Down";
  tokenId: string;
  price: number; // entry price per share (ask at fill)
  shares: number; // same share count on every leg
  costUsd: number; // dollars spent on this leg = shares × price
  orderId?: string;
  orderStatus?: string;
};

export type Direction = "A" | "B";
// A = BTC Up + ETH Down   |   B = BTC Down + ETH Up

/**
 * One settings row per timeframe.
 *   id = 300  → 5-minute desk
 *   id = 900  → 15-minute desk
 */
export const settings = pgTable("settings", {
  id: integer("id").primaryKey(), // 300 or 900 (seconds)
  threshold: numeric("threshold", { precision: 6, scale: 4 })
    .notNull()
    .default("0.90"),
  autoTrade: boolean("auto_trade").notNull().default(false),
  tradeSize: numeric("trade_size", { precision: 10, scale: 2 })
    .notNull()
    .default("100"),
  mode: text("mode").notNull().default("paper"), // 'paper' | 'live'
  orderType: text("order_type").notNull().default("FOK"), // 'FOK' | 'FAK'
  fakSlippage: numeric("fak_slippage", { precision: 5, scale: 4 })
    .notNull()
    .default("0.03"), // 3 cents default
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const ticks = pgTable("ticks", {
  id: serial("id").primaryKey(),
  tsMs: bigint("ts_ms", { mode: "number" }).notNull(),
  timeframe: integer("timeframe").notNull().default(300), // 300 or 900
  candleStart: integer("candle_start").notNull(),
  btcUpAsk: numeric("btc_up_ask", { precision: 8, scale: 4 }),
  btcDownAsk: numeric("btc_down_ask", { precision: 8, scale: 4 }),
  ethUpAsk: numeric("eth_up_ask", { precision: 8, scale: 4 }),
  ethDownAsk: numeric("eth_down_ask", { precision: 8, scale: 4 }),
  spreadA: numeric("spread_a", { precision: 8, scale: 4 }),
  spreadB: numeric("spread_b", { precision: 8, scale: 4 }),
});

/**
 * One wallet-config row per timeframe.
 *   id = 300  → 5-minute desk wallet
 *   id = 900  → 15-minute desk wallet
 */
export const walletConfig = pgTable("wallet_config", {
  id: integer("id").primaryKey(), // 300 or 900
  pkEnc: text("pk_enc").notNull(), // AES-256-GCM: v1.iv.tag.data (base64url)
  address: text("address"), // derived signer address
  funderAddress: text("funder_address"), // polymarket proxy/safe holding USDC
  signatureType: integer("signature_type").notNull().default(1),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const alerts = pgTable("alerts", {
  id: serial("id").primaryKey(),
  tsMs: bigint("ts_ms", { mode: "number" }).notNull(),
  timeframe: integer("timeframe").notNull().default(300),
  candleStart: integer("candle_start").notNull(),
  direction: text("direction").$type<Direction>().notNull(),
  combined: numeric("combined", { precision: 8, scale: 4 }).notNull(),
  btcPrice: numeric("btc_price", { precision: 8, scale: 4 }).notNull(),
  ethPrice: numeric("eth_price", { precision: 8, scale: 4 }).notNull(),
  threshold: numeric("threshold", { precision: 6, scale: 4 }).notNull(),
  acted: boolean("acted").notNull().default(false),
  tradeId: integer("trade_id"),
});

export const trades = pgTable("trades", {
  id: serial("id").primaryKey(),
  createdTsMs: bigint("created_ts_ms", { mode: "number" }).notNull(),
  timeframe: integer("timeframe").notNull().default(300),
  candleStart: integer("candle_start").notNull(),
  candleEnd: integer("candle_end").notNull(),
  direction: text("direction").$type<Direction>().notNull(),
  mode: text("mode").notNull().default("paper"), // 'paper' | 'live'
  source: text("source").notNull().default("auto"), // 'auto' | 'manual'
  status: text("status").notNull().default("open"), // 'open' | 'settled' | 'closed' | 'error'
  legs: jsonb("legs").$type<TradeLeg[]>().notNull(),
  stakeTotal: numeric("stake_total", { precision: 10, scale: 2 }).notNull(),
  payout: numeric("payout", { precision: 12, scale: 4 }),
  pnl: numeric("pnl", { precision: 12, scale: 4 }),
  alertId: integer("alert_id"),
  resolvedTsMs: bigint("resolved_ts_ms", { mode: "number" }),
  note: text("note"),
});

/**
 * Repeating UTC timeslots for auto-execution.
 * Example: timeframe=300, minuteOfDay=845  => every day at 14:05 UTC on 5m desk
 *          timeframe=900, minuteOfDay=840  => every day at 14:00 UTC on 15m desk
 */
export const scheduleSlots = pgTable(
  "schedule_slots",
  {
    id: serial("id").primaryKey(),
    timeframe: integer("timeframe").notNull(), // 300 or 900
    minuteOfDay: integer("minute_of_day").notNull(), // 0..1439 UTC
    enabled: boolean("enabled").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    uniqTfMinute: uniqueIndex("schedule_slots_tf_minute_idx").on(t.timeframe, t.minuteOfDay),
  })
);
