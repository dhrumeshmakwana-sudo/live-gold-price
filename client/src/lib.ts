// Shared gold math + formatting for the app and the widget.

export const TROY_OZ_GRAMS = 31.1034768;
export const TOLA_GRAMS = 11.6638038;

export interface UnitDef {
  id: string;
  label: string;
  grams: number;
}

export const UNITS: UnitDef[] = [
  { id: "oz", label: "Troy ounce", grams: TROY_OZ_GRAMS },
  { id: "g10", label: "10 grams", grams: 10 },
  { id: "g", label: "Gram", grams: 1 },
  { id: "tola", label: "Tola", grams: TOLA_GRAMS },
  { id: "kg", label: "Kilogram", grams: 1000 },
];

export interface KaratDef {
  id: number;
  label: string;
  purity: number; // fraction of pure gold
}

export const KARATS: KaratDef[] = [
  { id: 24, label: "24K · pure", purity: 1 },
  { id: 22, label: "22K · jewellery", purity: 22 / 24 },
  { id: 21, label: "21K", purity: 21 / 24 },
  { id: 18, label: "18K", purity: 18 / 24 },
  { id: 14, label: "14K", purity: 14 / 24 },
];

/** Currencies pinned to the top of the picker; the full list comes from the FX table. */
export const POPULAR_CURRENCIES = [
  "INR",
  "USD",
  "AED",
  "EUR",
  "GBP",
  "SAR",
  "QAR",
  "KWD",
  "OMR",
  "BHD",
  "SGD",
  "AUD",
  "CAD",
  "CHF",
  "PKR",
  "BDT",
  "NPR",
  "LKR",
  "MYR",
  "JPY",
  "CNY",
];

/**
 * India's gold tax stack. The effective import duty is 15% since 13 May 2026
 * (10% basic customs duty + 5% AIDC, raised from 6%), and it is built into
 * every domestic rate quoted in India (MCX, jewellers, rate boards). GST of
 * 3% is charged on top at purchase and is not part of the quoted rate.
 */
export const INDIA_IMPORT_DUTY = 0.15;
export const INDIA_GST = 0.03;

/** Multiplier turning the international spot price into the Indian domestic price. */
export const INDIA_PRICE_FACTOR = 1 + INDIA_IMPORT_DUTY;

/** Price in `currency` for `grams` of gold at `purity`, from the USD spot per troy oz. */
export function priceFor(
  spotUsdPerOz: number,
  rate: number,
  grams: number,
  purity: number,
): number {
  return (spotUsdPerOz * rate * grams * purity) / TROY_OZ_GRAMS;
}

export function fmtMoney(value: number, currency: string, digits = 2): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

/** Compact axis label, e.g. ₹1.24L-style avoided — plain k formatting with the currency symbol. */
export function fmtAxis(value: number, currency: string): string {
  const symbol = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
  })
    .formatToParts(0)
    .find((p) => p.type === "currency")?.value ?? "";
  const abs = Math.abs(value);
  const scaled =
    abs >= 1000 ? `${(value / 1000).toFixed(abs >= 10000 ? 0 : 1)}k` : value.toFixed(0);
  return `${symbol}${scaled}`;
}

export function fmtTime(iso: string, timeZone?: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    ...(timeZone ? { timeZone } : {}),
  }).format(d);
}
