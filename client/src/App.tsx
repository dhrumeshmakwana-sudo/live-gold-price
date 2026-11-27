import { useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
Area,
AreaChart,
CartesianGrid,
ResponsiveContainer,
Tooltip,
XAxis,
YAxis,
} from "recharts";
import { api } from "./api";
import {
INDIA_GST,
INDIA_IMPORT_DUTY,
INDIA_PRICE_FACTOR,
KARATS,
POPULAR_CURRENCIES,
TROY_OZ_GRAMS,
UNITS,
fmtAxis,
fmtMoney,
fmtTime,
priceFor,
type KaratDef,
type UnitDef,
} from "./lib";

const GOLD_QUERY_KEY = ["gold-data"] as const;

function unitById(id: string): UnitDef {
  return UNITS.find((u) => u.id === id) ?? UNITS[0]!;
}
function karatById(id: number): KaratDef {
  return KARATS.find((k) => k.id === id) ?? KARATS[0]!;
}

export function App() {
  const queryClient = useQueryClient();
  const forceRef = useRef(false);
  const [currency, setCurrency] = useState("INR");
  const [indiaPrice, setIndiaPrice] = useState(true);
  const [unitId, setUnitId] = useState("g10");
  const [karatId, setKaratId] = useState(24);
  const [weight, setWeight] = useState("10");
  const [calcKaratId, setCalcKaratId] = useState(22);

  const query = useQuery({
    queryKey: GOLD_QUERY_KEY,
    queryFn: async () => {
      const force = forceRef.current;
      forceRef.current = false;
      return api.getGoldData({ forceRefresh: force });
    },
    refetchInterval: 60_000,
    staleTime: 30_000,
  });

  const data = query.data;
  const spot = data?.spotUsd ?? null;
  const fxRate = data?.rates[currency] ?? null;
  // India's domestic gold price carries the 15% import duty on top of the
  // converted spot price — that is the rate MCX and jewellers quote. When INR
  // is selected and the India basis is on, every figure below is computed from
  // this duty-inclusive rate; the raw FX rate stays available as "World spot".
  const indiaBasis = currency === "INR" && indiaPrice;
  const rate =
    fxRate == null ? null : fxRate * (indiaBasis ? INDIA_PRICE_FACTOR : 1);
  const unit = unitById(unitId);
  const karat = karatById(karatId);
  const calcKarat = karatById(calcKaratId);

  const currencyOptions = useMemo(() => {
    const codes = data ? Object.keys(data.rates) : [];
    const pinned = POPULAR_CURRENCIES.filter((c) => codes.includes(c));
    const rest = codes.filter((c) => !POPULAR_CURRENCIES.includes(c)).sort();
    return [...pinned, ...rest];
  }, [data]);

  const heroPrice =
    spot != null && rate != null
      ? priceFor(spot, rate, unit.grams, karat.purity)
      : null;

  const chartData = useMemo(() => {
    if (!data || rate == null) return [];
    return data.history.map((p) => ({
      date: p.date,
      value: priceFor(p.close, rate, unit.grams, karat.purity),
    }));
  }, [data, rate, unit.grams, karat.purity]);

  const chartStats = useMemo(() => {
    if (chartData.length === 0) return null;
    let peak = chartData[0]!;
    for (const p of chartData) if (p.value > peak.value) peak = p;
    const first = chartData[0]!;
    const last = chartData[chartData.length - 1]!;
    const pct =
      first.value !== 0 ? ((last.value - first.value) / first.value) * 100 : 0;
    return { peak, pct };
  }, [chartData]);

  const weightNum = Number.parseFloat(weight);
  const calcValue =
    spot != null && rate != null && Number.isFinite(weightNum) && weightNum > 0
      ? priceFor(spot, rate, weightNum, calcKarat.purity)
      : null;

  const refresh = () => {
    forceRef.current = true;
    void queryClient.invalidateQueries({ queryKey: GOLD_QUERY_KEY });
  };

  const up = (data?.changePercent ?? 0) >= 0;

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-10 pt-5 sm:px-6">
      {/* Masthead row */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span
            className="live-dot inline-block h-2.5 w-2.5 rounded-full"
            style={{ background: "var(--up)" }}
            aria-hidden
          />
          <span className="text-xs font-semibold uppercase tracking-[0.18em]">
            Live spot · XAU
          </span>
        </div>
        <button
          type="button"
          onClick={refresh}
          disabled={query.isFetching}
          className="rounded-full border px-4 py-1.5 text-sm font-medium disabled:opacity-50"
          style={{ borderColor: "var(--border)", background: "var(--surface)" }}
        >
          {query.isFetching ? "Refreshing…" : "↻ Refresh"}
        </button>
      </div>

      {/* Currency picker */}
      <div className="mt-5 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium" style={{ color: "var(--dim)" }}>
            Currency
          </span>
          <select
            aria-label="Currency"
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
            className="rounded-lg border px-3 py-2 text-base font-semibold"
            style={{
              borderColor: "var(--border)",
              background: "var(--surface)",
              color: "var(--text)",
            }}
          >
            {(currencyOptions.length > 0 ? currencyOptions : ["INR", "USD"]).map(
              (c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ),
            )}
          </select>
        </label>
        <div
          className="flex overflow-hidden rounded-lg border"
          style={{ borderColor: "var(--border)" }}
          role="group"
          aria-label="Karat purity"
        >
          {KARATS.map((k) => (
            <button
              key={k.id}
              type="button"
              onClick={() => setKaratId(k.id)}
              aria-pressed={karatId === k.id}
              className="px-3 py-2 text-sm font-semibold"
              style={
                karatId === k.id
                  ? { background: "var(--accent)", color: "#fff" }
                  : { background: "var(--surface)", color: "var(--text)" }
              }
            >
              {k.id}K
            </button>
          ))}
        </div>
      </div>

      {/* Price basis — India (duty-inclusive) vs world spot, INR only */}
      {currency === "INR" && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <div
            className="flex overflow-hidden rounded-lg border"
            style={{ borderColor: "var(--border)" }}
            role="group"
            aria-label="Price basis"
          >
            <button
              type="button"
              onClick={() => setIndiaPrice(true)}
              aria-pressed={indiaPrice}
              className="px-3 py-2 text-sm font-semibold"
              style={
                indiaPrice
                  ? { background: "var(--accent)", color: "#fff" }
                  : { background: "var(--surface)", color: "var(--text)" }
              }
            >
              India price
            </button>
            <button
              type="button"
              onClick={() => setIndiaPrice(false)}
              aria-pressed={!indiaPrice}
              className="px-3 py-2 text-sm font-semibold"
              style={
                !indiaPrice
                  ? { background: "var(--accent)", color: "#fff" }
                  : { background: "var(--surface)", color: "var(--text)" }
              }
            >
              World spot
            </button>
          </div>
          <span className="text-xs" style={{ color: "var(--dim)" }}>
            {indiaPrice
              ? `Includes India's ${Math.round(INDIA_IMPORT_DUTY * 100)}% import duty — the rate MCX and jewellers quote`
              : "International spot price, before India's import duty"}
          </span>
        </div>
      )}

      {/* Unit chips */}
      <div
        className="mt-3 flex flex-wrap gap-2"
        role="group"
        aria-label="Weight unit"
      >
        {UNITS.map((u) => (
          <button
            key={u.id}
            type="button"
            onClick={() => setUnitId(u.id)}
            aria-pressed={unitId === u.id}
            className="rounded-full border px-3.5 py-1.5 text-sm font-medium"
            style={
              unitId === u.id
                ? {
                    borderColor: "var(--accent)",
                    color: "var(--accent)",
                    background: "var(--surface)",
                  }
                : {
                    borderColor: "var(--border)",
                    color: "var(--dim)",
                    background: "transparent",
                  }
            }
          >
            per {u.label.toLowerCase()}
          </button>
        ))}
      </div>

      {/* Hero price */}
      <section aria-label="Current gold price" className="mt-6">
        {query.isPending ? (
          <p className="py-10 text-center" style={{ color: "var(--dim)" }}>
            Fetching the live price…
          </p>
        ) : !data?.ok || heroPrice == null ? (
          <div className="py-10 text-center">
            <p className="font-display text-2xl">The live price is unreachable right now.</p>
            <p className="mt-2 text-sm" style={{ color: "var(--dim)" }}>
              The price source didn't respond. Check your connection and try again.
            </p>
            <button
              type="button"
              onClick={refresh}
              className="mt-4 rounded-full px-5 py-2 text-sm font-semibold text-white"
              style={{ background: "var(--accent)" }}
            >
              Try again
            </button>
          </div>
        ) : (
          <>
            <p className="text-sm" style={{ color: "var(--dim)" }}>
              Gold · {karat.label} · per {unit.label.toLowerCase()}
              {currency === "INR" &&
                (indiaBasis ? " · India price, duty included" : " · world spot")}
            </p>
            <p className="font-display tnum mt-1 text-[13vw] font-bold leading-none sm:text-7xl">
              {fmtMoney(heroPrice, currency, heroPrice >= 1000 ? 2 : 3)}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              {data.changePercent != null && (
                <span
                  className="tnum font-semibold"
                  style={{ color: up ? "var(--up)" : "var(--down)" }}
                >
                  {up ? "▲" : "▼"} {Math.abs(data.changePercent).toFixed(2)}% today
                  {data.changeUsd != null && rate != null && (
                    <>
                      {" "}
                      ({up ? "+" : "−"}
                      {fmtMoney(
                        Math.abs(data.changeUsd * rate * (unit.grams / TROY_OZ_GRAMS) * karat.purity),
                        currency,
                      )}{" "}
                      per {unit.label.toLowerCase()})
                    </>
                  )}
                </span>
              )}
              <span style={{ color: "var(--dim)" }}>
                {data.stale ? "Last known price · " : ""}
                {data.spotUpdatedAt
                  ? `Updated ${fmtTime(data.spotUpdatedAt)}`
                  : `Fetched ${fmtTime(data.fetchedAt)}`}
              </span>
            </div>

            {/* Stat strip */}
            <dl
              className="mt-6 grid grid-cols-2 gap-x-4 gap-y-4 border-y py-4 sm:grid-cols-4"
              style={{ borderColor: "var(--border)" }}
            >
              <Stat
                label="Per troy oz (USD)"
                value={spot != null ? fmtMoney(spot, "USD") : "—"}
              />
              <Stat
                label={`Day high · per ${unit.label.toLowerCase()}`}
                value={
                  data.dayHighUsd != null && rate != null
                    ? fmtMoney(priceFor(data.dayHighUsd, rate, unit.grams, karat.purity), currency)
                    : "—"
                }
              />
              <Stat
                label={`Day low · per ${unit.label.toLowerCase()}`}
                value={
                  data.dayLowUsd != null && rate != null
                    ? fmtMoney(priceFor(data.dayLowUsd, rate, unit.grams, karat.purity), currency)
                    : "—"
                }
              />
              <Stat
                label="52-week range · per oz"
                value={
                  data.week52LowUsd != null && data.week52HighUsd != null && rate != null
                    ? `${fmtMoney(data.week52LowUsd * rate, currency, 0)} – ${fmtMoney(data.week52HighUsd * rate, currency, 0)}`
                    : "—"
                }
              />
            </dl>
          </>
        )}
      </section>

      {/* Chart */}
      {data?.ok && chartData.length > 1 && (
        <section aria-label="Price history" className="mt-8">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-xl font-bold">
              Last {chartData.length} days
            </h2>
            {chartStats && (
              <p className="tnum text-sm" style={{ color: "var(--dim)" }}>
                <span
                  style={{
                    color: chartStats.pct >= 0 ? "var(--up)" : "var(--down)",
                  }}
                  className="font-semibold"
                >
                  {chartStats.pct >= 0 ? "+" : ""}
                  {chartStats.pct.toFixed(1)}%
                </span>{" "}
                over the period · peak {fmtMoney(chartStats.peak.value, currency, 0)}{" "}
                on{" "}
                {new Intl.DateTimeFormat("en-GB", {
                  day: "numeric",
                  month: "short",
                }).format(new Date(`${chartStats.peak.date}T00:00:00`))}
              </p>
            )}
          </div>
          <div className="mt-3 h-56 w-full sm:h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 6, right: 4, bottom: 0, left: 4 }}>
                <defs>
                  <linearGradient id="goldFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#d4a017" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="#d4a017" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
                <XAxis
                  dataKey="date"
                  tickFormatter={(d: string) =>
                    new Intl.DateTimeFormat("en-GB", {
                      day: "numeric",
                      month: "short",
                    }).format(new Date(`${d}T00:00:00`))
                  }
                  tick={{ fontSize: 11, fill: "var(--dim)" }}
                  axisLine={{ stroke: "var(--border)" }}
                  tickLine={false}
                  minTickGap={40}
                />
                <YAxis
                  domain={["auto", "auto"]}
                  tickFormatter={(v: number) => fmtAxis(v, currency)}
                  tick={{ fontSize: 11, fill: "var(--dim)" }}
                  axisLine={false}
                  tickLine={false}
                  width={64}
                />
                <Tooltip
                  formatter={(v: unknown) => [
                    typeof v === "number" ? fmtMoney(v, currency) : "—",
                    `Per ${unit.label.toLowerCase()} · ${karat.id}K`,
                  ]}
                  labelFormatter={(d: unknown) =>
                    typeof d === "string"
                      ? new Intl.DateTimeFormat("en-GB", {
                          weekday: "short",
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        }).format(new Date(`${d}T00:00:00`))
                      : ""
                  }
                  contentStyle={{
                    background: "var(--surface)",
                    border: "1px solid var(--border)",
                    borderRadius: 8,
                    color: "var(--text)",
                    fontSize: 13,
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="value"
                  stroke="#d4a017"
                  strokeWidth={2}
                  fill="url(#goldFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-1 text-xs" style={{ color: "var(--dim)" }}>
            {indiaBasis
              ? "Daily closing prices on the India basis: spot plus today's 15% import duty, converted at today's exchange rate."
              : "Daily closing prices, converted at today's exchange rate."}
          </p>
        </section>
      )}

      {/* Calculator */}
      {data?.ok && spot != null && rate != null && (
        <section
          aria-label="Gold value calculator"
          className="mt-10 rounded-2xl border p-5"
          style={{ borderColor: "var(--border)", background: "var(--surface)" }}
        >
          <h2 className="font-display text-xl font-bold">What is your gold worth?</h2>
          <div className="mt-4 flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium" style={{ color: "var(--dim)" }}>
                Weight (grams)
              </span>
              <input
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                aria-label="Weight in grams"
                value={weight}
                onChange={(e) => setWeight(e.target.value)}
                className="tnum w-32 rounded-lg border px-3 py-2 text-base"
                style={{
                  borderColor: "var(--border)",
                  background: "var(--bg)",
                  color: "var(--text)",
                }}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium" style={{ color: "var(--dim)" }}>
                Purity
              </span>
              <select
                aria-label="Calculator purity"
                value={calcKaratId}
                onChange={(e) => setCalcKaratId(Number(e.target.value))}
                className="rounded-lg border px-3 py-2 text-base font-medium"
                style={{
                  borderColor: "var(--border)",
                  background: "var(--bg)",
                  color: "var(--text)",
                }}
              >
                {KARATS.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.label}
                  </option>
                ))}
              </select>
            </label>
            <div className="pb-1">
              <p className="text-xs font-medium" style={{ color: "var(--dim)" }}>
                {indiaBasis
                  ? "Value at the India market rate"
                  : "Melt value at the live spot price"}
              </p>
              <p className="font-display tnum text-3xl font-bold">
                {calcValue != null
                  ? fmtMoney(calcValue, currency)
                  : "Enter a weight"}
              </p>
            </div>
          </div>
          <p className="mt-3 text-xs" style={{ color: "var(--dim)" }}>
            {indiaBasis
              ? "Value at the India market rate. Jewellers add making charges and GST, and buy back below the market rate."
              : "Melt value only — jewellers add making charges and taxes, and buy back below spot."}
          </p>
        </section>
      )}

      {/* All-karat table */}
      {data?.ok && spot != null && rate != null && (
        <section aria-label="Price by purity" className="mt-10">
          <h2 className="font-display text-xl font-bold">
            Price by purity · per {unit.label.toLowerCase()} · {currency}
          </h2>
          <div className="mt-3 divide-y" style={{ borderColor: "var(--border)" }}>
            {KARATS.map((k) => (
              <div
                key={k.id}
                className="flex items-baseline justify-between border-b py-2.5 last:border-b-0"
                style={{ borderColor: "var(--border)" }}
              >
                <span className="text-sm font-medium">{k.label}</span>
                <span className="tnum font-display text-lg font-bold">
                  {fmtMoney(priceFor(spot, rate, unit.grams, k.purity), currency)}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Footer */}
      <footer
        className="mt-10 border-t pt-4 text-xs leading-relaxed"
        style={{ borderColor: "var(--border)", color: "var(--dim)" }}
      >
        <p>
          Spot price: gold-api.com (XAU/USD), updated{" "}
          {data?.spotUpdatedAt ? fmtTime(data.spotUpdatedAt) : "—"}. Session stats
          and history: Yahoo Finance via XAU/USD. Exchange rates: ExchangeRate-API,{" "}
          {data?.ratesUpdatedAt ?? "—"}. Prices refresh automatically every minute
          while this page is open.
        </p>
        <p className="mt-2">
          {currency === "INR" ? (
            <>
              The India price is the live spot price converted to rupees plus India's{" "}
              {Math.round(INDIA_IMPORT_DUTY * 100)}% import duty (in force since 13 May
              2026) — the basis for MCX and jeweller rates.{" "}
              {Math.round(INDIA_GST * 100)}% GST and making charges are added when you
              buy. Switch to World spot to see the price before duty.
            </>
          ) : (
            "This is the international spot (melt) price. Local jeweller prices differ — they include import duty, GST and making charges."
          )}
        </p>
      </footer>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs font-medium" style={{ color: "var(--dim)" }}>
        {label}
      </dt>
      <dd className="tnum mt-0.5 text-base font-semibold">{value}</dd>
    </div>
  );
}
