import { addDays, isValid, parseISO, startOfToday } from "date-fns";
import type { DateRange } from "react-day-picker";
import { nightKey } from "@/lib/pricing";

/** What the guest searched for. `destination` is a slug. */
export type StaySearch = { destination: string; range?: DateRange; guests: number; occasion: string };

export const EMPTY_STAY: StaySearch = { destination: "", range: undefined, guests: 0, occasion: "" };

function day(value: string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const d = parseISO(value);
  return isValid(d) ? d : undefined;
}

/** Reads /villas?destination=mhow&from=2027-01-01&to=2027-01-03&guests=8. Past or impossible dates are ignored. */
export function stayFromParams(p: URLSearchParams): StaySearch {
  const from = day(p.get("from"));
  const to = day(p.get("to"));
  const usable = from && from >= startOfToday();
  // A link with a far-off end date shouldn't make us count thousands of nights
  const range = usable ? { from, to: to && to > from && to <= addDays(from, 366) ? to : undefined } : undefined;
  const guests = Math.floor(Number(p.get("guests")));
  return { destination: p.get("destination") ?? "", range, guests: guests > 0 && guests <= 500 ? guests : 0, occasion: (p.get("occasion") ?? "").slice(0, 120) };
}

export function stayToParams(s: StaySearch, params = new URLSearchParams()) {
  if (s.destination) params.set("destination", s.destination);
  if (s.range?.from) params.set("from", nightKey(s.range.from));
  if (s.range?.from && s.range.to && s.range.to > s.range.from) params.set("to", nightKey(s.range.to));
  if (s.guests) params.set("guests", String(s.guests));
  if (s.occasion) params.set("occasion", s.occasion);
  return params;
}

/**
 * The last search, kept while the guest moves around the site so enquiry forms start with their
 * dates filled in. In memory only: a reload starts fresh.
 */
let last: StaySearch = EMPTY_STAY;
export const rememberStay = (s: StaySearch) => {
  last = s;
};
export const lastStay = () => last;
