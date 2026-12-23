"use client";

import { m, AnimatePresence } from "motion/react";
import { useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { StaySearchForm } from "@/components/enquiry/StaySearchForm";
import { ListStayContext } from "@/components/villa/StayPrice";
import { Rail } from "@/components/villa/VillaCarousel";
import type { Villa, VillaCategory } from "@/data/types";
import { isTaken, useAvailability } from "@/lib/availability";
import { fill } from "@/lib/fill";
import { stayNights } from "@/lib/pricing";
import { EMPTY_STAY, rememberStay, stayFromParams, stayToParams, type StaySearch } from "@/lib/stay";
import { cn, pluralise } from "@/lib/utils";

const SEARCH_EVENT = "ss:villa-filters";

function subscribeToSearch(onChange: () => void) {
  window.addEventListener("popstate", onChange);
  window.addEventListener(SEARCH_EVENT, onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(SEARCH_EVENT, onChange);
  };
}

export type Filters = {
  category: string;
  pool: boolean;
  pets: boolean;
  /** Destination, dates, guests and occasion from the search form */
  stay: StaySearch;
};

const defaultFilters: Filters = { category: "all", pool: false, pets: false, stay: EMPTY_STAY };

/** Reads filters from a shared link like /villas?category=luxury&pool=1&from=2027-01-01&to=2027-01-03 */
function filtersFromSearch(search: string, slugs: string[]): Filters {
  const p = new URLSearchParams(search);
  // "value" was the old name for budget; older shared links still use it
  const category = p.get("category") === "value" ? "budget" : (p.get("category") ?? "");
  return {
    category: slugs.includes(category) ? category : "all",
    pool: p.get("pool") === "1",
    pets: p.get("pets") === "1",
    stay: stayFromParams(p),
  };
}

const ease = [0.16, 1, 0.3, 1] as const;

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "inline-flex h-11 items-center rounded-full border px-5 text-[0.9375rem] font-medium whitespace-nowrap transition-colors duration-300",
        active ? "border-gold bg-gold text-white" : "border-line bg-white text-ink hover:border-gold",
      )}
    >
      {children}
    </button>
  );
}

/**
 * Villas listing: title on the left, one row of filter chips on the right, the stay search below,
 * then one band per category (Luxury, Budget), each a sideways-scrolling rail of cards.
 * Filters live in the URL so a filtered list can be shared on WhatsApp.
 */
export type BrowserLabels = {
  allLabel: string;
  poolLabel: string;
  groupLabel: string;
  groupSize: number;
  petsLabel: string;
  emptyTitle: string;
  emptyBody: string;
  emptyReset: string;
  searchLabel: string;
  unavailableLabel: string;
};

export function VillaBrowser({
  villas,
  heading,
  intro,
  categories,
  labels,
  children,
}: {
  villas: Villa[];
  heading: string;
  intro: string;
  categories: VillaCategory[];
  labels: BrowserLabels;
  /** Pre-rendered cards keyed by slug (server components) */
  children: Record<string, ReactNode>;
}) {
  const BIG_GROUP = labels.groupSize || 12;
  const slugKey = categories.map((c) => c.slug).join(",");
  // The server renders every villa (good for search engines); a shared link applies once the page hydrates.
  const search = useSyncExternalStore(subscribeToSearch, () => window.location.search, () => "");
  const f = useMemo(() => (search ? filtersFromSearch(search, slugKey.split(",")) : defaultFilters), [search, slugKey]);
  const { stay } = f;
  const big = stay.guests === BIG_GROUP;

  // Enquiry forms opened from here, or on the villa pages, start with these dates
  useEffect(() => rememberStay(stay), [stay]);

  const update = (patch: Partial<Filters>) => {
    const next = { ...f, ...patch };
    const params = new URLSearchParams();
    if (next.category !== "all") params.set("category", next.category);
    if (next.pool) params.set("pool", "1");
    if (next.pets) params.set("pets", "1");
    const qs = stayToParams(next.stay, params).toString();
    window.history.replaceState(null, "", qs ? `${window.location.pathname}?${qs}` : window.location.pathname);
    window.dispatchEvent(new Event(SEARCH_EVENT));
  };

  const nights = useMemo(() => (stay.range?.from ? stayNights(stay.range.from, stay.range.to) : []), [stay]);
  const availability = useAvailability(nights.length > 0, nights.join());
  const listStay = useMemo(
    () => ({
      nights,
      complete: Boolean(stay.range?.to),
      taken: new Set(villas.filter((v) => v.status === "live" && isTaken(availability.nights[v.slug], nights)).map((v) => v.slug)),
      unavailableLabel: labels.unavailableLabel,
    }),
    [nights, stay, villas, availability.nights, labels.unavailableLabel],
  );
  const { taken } = listStay;

  const results = useMemo(() => {
    const list = villas.filter(
      (v) =>
        (f.category === "all" || v.category === f.category) &&
        (!stay.destination || v.destination === stay.destination) &&
        (!stay.guests || v.guests.max >= stay.guests) &&
        (!f.pool || v.privatePool) &&
        (!f.pets || v.petFriendly),
    );
    // Free villas first, then the ones taken on these dates, then those not open yet
    const rank = (v: Villa) => (v.status !== "live" ? 2 : taken.has(v.slug) ? 1 : 0);
    return [...list].sort((a, b) => rank(a) - rank(b));
  }, [villas, f, stay, taken]);

  // One section per category, in the order given; empty ones are left out
  const sections = categories.map((category) => ({ category, list: results.filter((v) => v.category === category.slug) })).filter((s) => s.list.length);

  const stayKey = stayToParams(stay).toString();
  const freeCount = sections.flatMap((s) => s.list).filter((v) => v.status === "live" && !taken.has(v.slug)).length;
  const searchProps = {
    submitLabel: labels.searchLabel,
    initial: stay,
    placement: "villas_page",
    onSearch: (next: StaySearch) => update({ stay: next }),
  };
  const filtered = f.category !== "all" || f.pool || f.pets || stayKey !== "";
  const reset = () => update(defaultFilters);

  return (
    <div className="container-page pb-16 lg:pb-24">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between lg:gap-10">
        <div className="mt-5 lg:mt-6">
          <h1 className="type-display-xl">{heading}</h1>
          <p className="mt-3 max-w-xl text-ink-soft">{intro}</p>
        </div>
        <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 md:mx-0 md:flex-wrap md:px-0 lg:justify-end" role="group" aria-label="Filter villas">
          <Chip active={!filtered} onClick={reset}>
            {labels.allLabel}
          </Chip>
          {categories.map((c) => (
            <Chip key={c.slug} active={f.category === c.slug} onClick={() => update({ category: f.category === c.slug ? "all" : c.slug })}>
              {c.short}
            </Chip>
          ))}
          <Chip active={f.pool} onClick={() => update({ pool: !f.pool })}>
            {labels.poolLabel}
          </Chip>
          <Chip active={big} onClick={() => update({ stay: { ...stay, guests: big ? 0 : BIG_GROUP } })}>
            {fill(labels.groupLabel, { n: BIG_GROUP })}
          </Chip>
          <Chip active={f.pets} onClick={() => update({ pets: !f.pets })}>
            {labels.petsLabel}
          </Chip>
        </div>
      </div>

      {/* Keyed by the search, so the fields follow the address bar (shared links, back button, reset) */}
      <div key={stayKey} className="mt-6 lg:mt-7">
        <StaySearchForm layout="compact" {...searchProps} className="border border-line lg:hidden" />
        <StaySearchForm layout="bar" {...searchProps} className="border border-line max-lg:hidden" />
      </div>

      <p className={cn("mt-4 text-[0.9375rem] text-ink-soft", !nights.length && "sr-only")} aria-live="polite">
        {!nights.length
          ? pluralise(results.length, "villa")
          : availability.status === "error"
            ? "We couldn't check these dates just now. Send an enquiry and we'll confirm on WhatsApp."
            : availability.status === "loading"
              ? "Checking your dates…"
              : `${pluralise(freeCount, "villa")} available for your dates`}
      </p>

      {results.length ? (
        <div className="mt-8 lg:mt-10">
          <ListStayContext value={listStay}>
            <AnimatePresence mode="popLayout" initial={false}>
              {sections.map(({ category, list }) => (
                <m.section
                  key={category.slug}
                  layout
                  initial={{ opacity: 0, y: 24 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.98 }}
                  transition={{ duration: 0.6, ease }}
                  aria-labelledby={`cat-${category.slug}`}
                  className="border-t border-line py-8 first:border-t-0 first:pt-0 lg:py-10"
                >
                  <div className="mb-6 flex items-end justify-between gap-4">
                    <div>
                      <h2 id={`cat-${category.slug}`} className="type-display-l">
                        {category.label}
                      </h2>
                      <p className="mt-1 max-w-2xl text-[0.9375rem] text-ink-soft">{category.blurb}</p>
                    </div>
                    <p className="shrink-0 text-[0.9375rem] text-ink-soft">{list.length === 1 ? "1 villa" : `${list.length} villas`}</p>
                  </div>
                  {/* Keyed by the villas shown, so a new filter starts the rail from the first card */}
                  <Rail key={list.map((v) => v.slug).join()} label={category.label}>
                    {list.map((v) => children[v.slug])}
                  </Rail>
                </m.section>
              ))}
            </AnimatePresence>
          </ListStayContext>
        </div>
      ) : (
        <div className="mt-8 rounded-[8px] bg-sand px-6 py-16 text-center">
          <p className="type-display-m">{labels.emptyTitle}</p>
          <p className="mx-auto mt-3 max-w-md text-ink-soft">{labels.emptyBody}</p>
          <button type="button" onClick={reset} className="mt-6 font-semibold text-gold-deep underline underline-offset-4">
            {labels.emptyReset}
          </button>
        </div>
      )}
    </div>
  );
}
