"use client";

import { createContext, useContext, useSyncExternalStore } from "react";
import { quoteStay, ratesOn, todayInIndia, type Rates } from "@/lib/pricing";
import { cn, formatINR, pluralise } from "@/lib/utils";

/** The dates picked on the villas list, for the cards inside it. Empty everywhere else. */
type ListStay = { nights: string[]; /** False until a check-out is picked */ complete: boolean; taken: Set<string>; unavailableLabel: string };

export const ListStayContext = createContext<ListStay>({ nights: [], complete: false, taken: new Set(), unavailableLabel: "" });

const noop = () => () => {};
/** Empty while server-rendering, because a cached page can be older than today */
const useToday = () => useSyncExternalStore(noop, todayInIndia, () => "");

/** Tonight's nightly price: the normal one, or the special one while a price period is running */
export function NightlyPrice({ rates, kind = "weekday" }: { rates: Rates; kind?: "weekday" | "weekend" }) {
  const price = ratesOn(rates, useToday())[kind];
  return price === undefined ? null : <>{formatINR(price)}</>;
}

/** The lowest nightly price among several villas, for "From ₹…" lines */
export function LowestPrice({ list }: { list: Rates[] }) {
  const today = useToday();
  const prices = list.map((r) => ratesOn(r, today).weekday).filter((p): p is number => p !== undefined);
  return prices.length ? <>{formatINR(Math.min(...prices))}</> : null;
}

/** Price block on a villa card: per night, or the total once dates are picked on the villas list */
export function CardPrice({ rates, fromLabel, perNight, className }: { rates: Rates; fromLabel: string; perNight: string; className?: string }) {
  const stay = useContext(ListStayContext);
  const quote = stay.complete ? quoteStay(rates, stay.nights) : null;
  return (
    <p className={cn("shrink-0 text-right", className)}>
      <span className="block text-[0.8125rem] text-ink-soft">{quote ? "total" : fromLabel}</span>
      <span className="type-price text-[1.375rem] leading-tight">{quote ? formatINR(quote.total) : <NightlyPrice rates={rates} />}</span>
      <span className="block text-[0.8125rem] text-ink-soft">{quote ? `for ${pluralise(quote.nights, "night")}` : perNight}</span>
    </p>
  );
}

/** Veil and label over the card photo when the villa is taken on the picked dates */
export function UnavailableMark({ slug }: { slug: string }) {
  const { taken, unavailableLabel } = useContext(ListStayContext);
  if (!taken.has(slug)) return null;
  return (
    <span className="absolute inset-0 flex items-end bg-white/45 p-4">
      <span className="rounded-full bg-night px-3.5 py-1.5 text-[0.8125rem] font-semibold text-white">{unavailableLabel}</span>
    </span>
  );
}
