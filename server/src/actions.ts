// Actions for Live Gold Price.
//
// One read action, `getGoldData`, assembles everything the page needs:
//   - live spot price (USD / troy oz) from api.gold-api.com
//   - session change, day high/low, 52-week range and ~3 months of daily
//     closes from ctx.tool.finance_ticker("XAUUSD")
//   - FX rates vs USD from open.er-api.com (~160 currencies)
//
// Snapshots are cached in ctx.db (60s for the gold snapshot, 6h for FX) so
// repeat opens stay fast and don't hammer the sources. When a source is
// unreachable, the last cached snapshot is returned flagged `stale`; when
// there is no cache at all, the fields come back null and the page shows an
// honest error state with a working refresh. Nothing is ever invented.

import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { eq } from "drizzle-orm";
import * as schema from "./schema";

const GOLD_TTL_MS = 60_000;
const FX_TTL_MS = 6 * 60 * 60_000;

const historyPoint = z.object({ date: z.string(), close: z.number() });

const goldDataResponse = z.object({
  ok: z.boolean(),
  stale: z.boolean(),
  spotUsd: z.number().nullable(),
  spotUpdatedAt: z.string().nullable(),
  changeUsd: z.number().nullable(),
  changePercent: z.number().nullable(),
  dayHighUsd: z.number().nullable(),
  dayLowUsd: z.number().nullable(),
  week52HighUsd: z.number().nullable(),
  week52LowUsd: z.number().nullable(),
  marketStatus: z.string().nullable(),
  history: z.array(historyPoint),
  rates: z.record(z.string(), z.number()),
  ratesUpdatedAt: z.string().nullable(),
  fetchedAt: z.string(),
});

type GoldData = z.infer<typeof goldDataResponse>;

const EMPTY: GoldData = {
  ok: false,
  stale: true,
  spotUsd: null,
  spotUpdatedAt: null,
  changeUsd: null,
  changePercent: null,
  dayHighUsd: null,
  dayLowUsd: null,
  week52HighUsd: null,
  week52LowUsd: null,
  marketStatus: null,
  history: [],
  rates: {},
  ratesUpdatedAt: null,
  fetchedAt: new Date(0).toISOString(),
};

async function readCache(
  ctx: Ctx,
  key: string,
): Promise<{ payload: string; fetchedAt: Date } | null> {
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select()
    .from(schema.cache)
    .where(eq(schema.cache.key, key))
    .limit(1);
  const row = rows[0];
  return row ? { payload: row.payload, fetchedAt: row.fetchedAt } : null;
}

async function writeCache(ctx: Ctx, key: string, payload: string): Promise<void> {
  const db = ctx.db<typeof schema>();
  await db
    .insert(schema.cache)
    .values({ key, payload, fetchedAt: new Date() })
    .onConflictDoUpdate({
      target: schema.cache.key,
      set: { payload, fetchedAt: new Date() },
    });
}

interface GoldSnapshot {
  spotUsd: number | null;
  spotUpdatedAt: string | null;
  changeUsd: number | null;
  changePercent: number | null;
  dayHighUsd: number | null;
  dayLowUsd: number | null;
  week52HighUsd: number | null;
  week52LowUsd: number | null;
  marketStatus: string | null;
  history: { date: string; close: number }[];
}

async function fetchGoldSnapshot(ctx: Ctx): Promise<GoldSnapshot> {
  const snap: GoldSnapshot = {
    spotUsd: null,
    spotUpdatedAt: null,
    changeUsd: null,
    changePercent: null,
    dayHighUsd: null,
    dayLowUsd: null,
    week52HighUsd: null,
    week52LowUsd: null,
    marketStatus: null,
    history: [],
  };

  // Live spot price — the headline number.
  try {
    const res = await fetch("https://api.gold-api.com/price/XAU");
    if (res.ok) {
      const j = (await res.json()) as {
        price?: unknown;
        updatedAt?: unknown;
      };
      if (typeof j.price === "number" && j.price > 0) snap.spotUsd = j.price;
      if (typeof j.updatedAt === "string") snap.spotUpdatedAt = j.updatedAt;
    }
  } catch {
    // Spot source unreachable; the ticker quote below can still fill the price.
  }

  // Session stats + daily history.
  try {
    const t = await ctx.tool.finance_ticker("XAUUSD", { interval: "1d" });
    const inst = t.content.instrument;
    if (inst) {
      if (snap.spotUsd == null && typeof inst.price === "number") {
        snap.spotUsd = inst.price;
        snap.spotUpdatedAt = inst.as_of ?? snap.spotUpdatedAt;
      }
      snap.changeUsd = inst.change ?? null;
      snap.changePercent = inst.change_percent ?? null;
      snap.dayHighUsd = inst.high ?? null;
      snap.dayLowUsd = inst.low ?? null;
      snap.week52HighUsd = inst.week_52_high ?? null;
      snap.week52LowUsd = inst.week_52_low ?? null;
      snap.marketStatus = inst.market_status ?? null;
      const points = inst.history?.points ?? [];
      snap.history = points
        .filter(
          (p): p is { date: string; close: number } =>
            typeof p.date === "string" && typeof p.close === "number",
        )
        .map((p) => ({ date: p.date, close: p.close }));
    }
  } catch {
    // Ticker channel unavailable; spot-only snapshot is still useful.
  }

  return snap;
}

interface FxSnapshot {
  rates: Record<string, number>;
  ratesUpdatedAt: string | null;
}

async function fetchFxSnapshot(): Promise<FxSnapshot> {
  const res = await fetch("https://open.er-api.com/v6/latest/USD");
  if (!res.ok) throw new Error(`FX source returned ${res.status}`);
  const j = (await res.json()) as {
    result?: unknown;
    rates?: unknown;
    time_last_update_utc?: unknown;
  };
  if (j.result !== "success" || typeof j.rates !== "object" || j.rates === null) {
    throw new Error("FX source returned an unexpected payload");
  }
  const rates: Record<string, number> = { USD: 1 };
  for (const [code, value] of Object.entries(j.rates as Record<string, unknown>)) {
    if (typeof value === "number" && value > 0) rates[code] = value;
  }
  return {
    rates,
    ratesUpdatedAt:
      typeof j.time_last_update_utc === "string" ? j.time_last_update_utc : null,
  };
}

async function loadGold(ctx: Ctx, force: boolean): Promise<{ snap: GoldSnapshot; stale: boolean; fetchedAt: Date }> {
  const cached = await readCache(ctx, "gold");
  if (!force && cached && Date.now() - cached.fetchedAt.getTime() < GOLD_TTL_MS) {
    return {
      snap: JSON.parse(cached.payload) as GoldSnapshot,
      stale: false,
      fetchedAt: cached.fetchedAt,
    };
  }
  const snap = await fetchGoldSnapshot(ctx);
  if (snap.spotUsd != null) {
    await writeCache(ctx, "gold", JSON.stringify(snap));
    return { snap, stale: false, fetchedAt: new Date() };
  }
  if (cached) {
    return {
      snap: JSON.parse(cached.payload) as GoldSnapshot,
      stale: true,
      fetchedAt: cached.fetchedAt,
    };
  }
  return { snap, stale: true, fetchedAt: new Date() };
}

async function loadFx(ctx: Ctx, force: boolean): Promise<FxSnapshot> {
  const cached = await readCache(ctx, "fx");
  if (!force && cached && Date.now() - cached.fetchedAt.getTime() < FX_TTL_MS) {
    return JSON.parse(cached.payload) as FxSnapshot;
  }
  try {
    const fx = await fetchFxSnapshot();
    await writeCache(ctx, "fx", JSON.stringify(fx));
    return fx;
  } catch {
    if (cached) return JSON.parse(cached.payload) as FxSnapshot;
    return { rates: { USD: 1 }, ratesUpdatedAt: null };
  }
}

export const Actions = {
  getGoldData: defineAction({
    description:
      "Returns the live gold spot price (USD per troy ounce), session change, day and 52-week ranges, daily price history, and FX rates for converting into any currency.",
    request: z.object({
      forceRefresh: z.boolean().default(false),
    }),
    response: goldDataResponse,
    async handler(ctx, args): Promise<GoldData> {
      try {
        const [gold, fx] = await Promise.all([
          loadGold(ctx, args.forceRefresh),
          loadFx(ctx, args.forceRefresh),
        ]);
        const { snap } = gold;
        return {
          ok: snap.spotUsd != null,
          stale: gold.stale,
          spotUsd: snap.spotUsd,
          spotUpdatedAt: snap.spotUpdatedAt,
          changeUsd: snap.changeUsd,
          changePercent: snap.changePercent,
          dayHighUsd: snap.dayHighUsd,
          dayLowUsd: snap.dayLowUsd,
          week52HighUsd: snap.week52HighUsd,
          week52LowUsd: snap.week52LowUsd,
          marketStatus: snap.marketStatus,
          history: snap.history,
          rates: fx.rates,
          ratesUpdatedAt: fx.ratesUpdatedAt,
          fetchedAt: gold.fetchedAt.toISOString(),
        };
      } catch {
        return { ...EMPTY, fetchedAt: new Date().toISOString() };
      }
    },
  }),
} satisfies ActionsModule;
