// The widget: a glanceable live gold price — INR per 10 g (24K) on the India
// basis (spot + 15% import duty, the rate MCX and jewellers quote) as the
// focal number, with the day change and the USD per-ounce reference beneath
// it. Reads through the same getGoldData action as the app.

import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import { INDIA_PRICE_FACTOR, fmtMoney, fmtTime, priceFor } from "./lib";
import { widgetId, widgetSize } from "./spaceTarget";

export function Widget() {
  const query = useQuery({
    queryKey: ["gold-data"],
    queryFn: () => api.getGoldData({ forceRefresh: false }),
    staleTime: 30_000,
  });

  const data = query.data;
  const spot = data?.spotUsd ?? null;
  const inrRate = data?.rates["INR"] ?? null;
  const per10g =
    spot != null && inrRate != null
      ? priceFor(spot, inrRate * INDIA_PRICE_FACTOR, 10, 1)
      : null;
  const pct = data?.changePercent ?? null;
  const up = (pct ?? 0) >= 0;
  const large = widgetSize === "large";

  return (
    <div
      className="flex h-screen w-screen flex-col justify-center overflow-hidden p-4"
      data-widget={widgetId ?? "default"}
      data-widget-size={widgetSize ?? "small"}
      style={{ color: "var(--text)" }}
    >
      <div className="flex items-center gap-1.5">
        <span
          className="live-dot inline-block h-2 w-2 rounded-full"
          style={{ background: "var(--up)" }}
          aria-hidden
        />
        <span className="text-[11px] font-semibold uppercase tracking-[0.16em]">
          Gold · live
        </span>
      </div>

      {query.isPending ? (
        <p className="mt-2 text-sm" style={{ color: "var(--dim)" }}>
          Fetching price…
        </p>
      ) : !data?.ok || per10g == null ? (
        <p className="mt-2 text-sm" style={{ color: "var(--dim)" }}>
          Price unavailable right now.
        </p>
      ) : (
        <>
          <p
            className={`font-display tnum mt-1 font-bold leading-none ${large ? "text-5xl" : "text-3xl"}`}
          >
            {fmtMoney(per10g, "INR", 0)}
          </p>
          <p className="mt-1 text-xs" style={{ color: "var(--dim)" }}>
            per 10 g · 24K · India price incl. duty
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs">
            {pct != null && (
              <span
                className="tnum font-semibold"
                style={{ color: up ? "var(--up)" : "var(--down)" }}
              >
                {up ? "▲" : "▼"} {Math.abs(pct).toFixed(2)}% today
              </span>
            )}
            {spot != null && (
              <span className="tnum" style={{ color: "var(--dim)" }}>
                {fmtMoney(spot, "USD", 0)} / oz
              </span>
            )}
          </div>
          {large && data.spotUpdatedAt && (
            <p className="mt-2 text-[11px]" style={{ color: "var(--dim)" }}>
              Updated {fmtTime(data.spotUpdatedAt)}
            </p>
          )}
        </>
      )}
    </div>
  );
}
