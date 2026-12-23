import { addDays, format, parseISO } from "date-fns";
import type { PricePeriod } from "@/data/types";

/** What a villa costs per night. `priceFrom` is missing when the team hides the price. */
export type Rates = { priceFrom?: number; weekendPrice?: number; pricePeriods?: PricePeriod[] };

/** "yyyy-MM-dd" for a night, in the guest's own calendar (the dates they tapped) */
export const nightKey = (d: Date) => format(d, "yyyy-MM-dd");

/** Today's date in India, whatever the visitor's or server's timezone */
export const todayInIndia = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

/** Friday and Saturday nights are charged at the weekend price */
const isWeekendNight = (night: string) => [5, 6].includes(parseISO(night).getDay());

/** Adds the increase of the special period this night falls in, if any */
function adjust(price: number, night: string, periods: PricePeriod[] = []) {
  const p = periods.find((x) => x.from <= night && night <= x.to);
  if (!p) return price;
  return Math.round(p.type === "percent" ? price * (1 + p.value / 100) : price + p.value);
}

/** The prices to show before dates are picked: normal ones, or the special ones while a period is running */
export function ratesOn(rates: Rates, night: string) {
  return {
    weekday: rates.priceFrom === undefined ? undefined : adjust(rates.priceFrom, night, rates.pricePeriods),
    weekend: rates.weekendPrice ? adjust(rates.weekendPrice, night, rates.pricePeriods) : undefined,
  };
}

/** Nights of a stay: check-in up to the night before check-out. A check-in on its own counts as one night. */
export function stayNights(from: Date, to?: Date) {
  const nights = [nightKey(from)];
  if (to) for (let d = addDays(from, 1); d < to; d = addDays(d, 1)) nights.push(nightKey(d));
  return nights;
}

export type Quote = { nights: number; total: number; /** Nights grouped by price, cheapest first */ lines: { nights: number; price: number }[] };

/** The price of a stay, night by night. Null when the villa's price is hidden. */
export function quoteStay(rates: Rates, nights: string[]): Quote | null {
  if (rates.priceFrom === undefined || !nights.length) return null;
  const base = rates.priceFrom;
  const counts = new Map<number, number>();
  let total = 0;
  for (const night of nights) {
    const price = adjust(isWeekendNight(night) ? rates.weekendPrice || base : base, night, rates.pricePeriods);
    counts.set(price, (counts.get(price) ?? 0) + 1);
    total += price;
  }
  return { nights: nights.length, total, lines: [...counts].map(([price, n]) => ({ price, nights: n })).sort((a, b) => a.price - b.price) };
}
