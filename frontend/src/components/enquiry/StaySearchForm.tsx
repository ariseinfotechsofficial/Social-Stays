"use client";

import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/ssr";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { DatesField, GuestsField, GuestsSelect, SelectField } from "@/components/enquiry/fields";
import { useSite } from "@/components/layout/SiteProvider";
import { Button } from "@/components/ui/Button";
import { track } from "@/lib/analytics";
import { EMPTY_STAY, stayToParams, type StaySearch } from "@/lib/stay";
import { cn } from "@/lib/utils";

/**
 * Destination, dates, guests and occasion → the villas list with the villas free on those dates first.
 * Nothing is saved: name and mobile are asked when the guest enquires about a villa.
 */
export function StaySearchForm({
  layout,
  submitLabel,
  initial = EMPTY_STAY,
  placement,
  onSearch,
  className,
}: {
  /** "bar" = one row on large screens; "compact" = 2×2 grid for phones and tablets */
  layout: "bar" | "compact";
  submitLabel: string;
  initial?: StaySearch;
  placement: string;
  /** Used by the villas page to filter in place; without it the form opens the villas page */
  onSearch?: (stay: StaySearch) => void;
  className?: string;
}) {
  const id = useId();
  const router = useRouter();
  const site = useSite();
  const e = site.enquiry;
  const [stay, setStay] = useState(initial);
  const set = (patch: Partial<StaySearch>) => setStay((s) => ({ ...s, ...patch }));

  const submit = (ev: React.FormEvent) => {
    ev.preventDefault();
    track("villa_search", { placement, destination: stay.destination || undefined, has_dates: Boolean(stay.range?.from), guests: stay.guests || undefined });
    if (onSearch) return onSearch(stay);
    const qs = stayToParams(stay).toString();
    router.push(qs ? `/villas?${qs}` : "/villas");
  };

  const destinations = site.destinations.map((d) => ({ value: d.slug, label: d.name }));
  const occasions = e.occasions.map((o) => ({ value: o, label: o }));
  const destLabel = e.destinationLabel || "Destination";
  const occLabel = e.occasionLabel || "Occasion";
  const icon = <MagnifyingGlassIcon weight="regular" className="size-5" />;

  if (layout === "compact") {
    // Hairline grid: cells sit on a 1px gap over the line colour
    const tile = "bg-white px-4 py-3";
    return (
      <form onSubmit={submit} className={cn("overflow-hidden rounded-[14px] bg-white", className)} aria-label="Search villas">
        <div className="grid grid-cols-2 gap-px bg-line md:grid-cols-4">
          <SelectField id={`${id}-dest`} label={destLabel} value={stay.destination} onChange={(destination) => set({ destination })} options={destinations} placeholder={e.destinationShort || "Anywhere"} className={tile} />
          <DatesField id={`${id}-dates`} range={stay.range} onChange={(range) => set({ range })} compact className={tile} />
          <GuestsSelect id={`${id}-guests`} value={stay.guests} onChange={(guests) => set({ guests })} className={tile} />
          <SelectField id={`${id}-occasion`} label={occLabel} value={stay.occasion} onChange={(occasion) => set({ occasion })} options={occasions} placeholder={e.occasionShort || "Getaway"} className={tile} />
        </div>
        <div className="border-t border-line p-2.5">
          <Button type="submit" size="lg" className="w-full" icon={icon}>
            {submitLabel}
          </Button>
        </div>
      </form>
    );
  }

  const cell = "px-6 border-r border-line";
  return (
    <form
      onSubmit={submit}
      className={cn("grid h-[5.25rem] grid-cols-[1.1fr_1.25fr_1.15fr_1.1fr_auto] items-center rounded-full bg-white pl-3", className)}
      aria-label="Search villas"
    >
      <SelectField id={`${id}-dest`} label={destLabel} value={stay.destination} onChange={(destination) => set({ destination })} options={destinations} placeholder={e.destinationPlaceholder || "Anywhere near Indore"} className={cell} />
      <DatesField id={`${id}-dates`} range={stay.range} onChange={(range) => set({ range })} className={cell} />
      <GuestsField id={`${id}-guests`} value={stay.guests} onChange={(guests) => set({ guests })} className={cell} />
      <SelectField id={`${id}-occasion`} label={occLabel} value={stay.occasion} onChange={(occasion) => set({ occasion })} options={occasions} placeholder={e.occasionPlaceholder || "Just a getaway"} className={cn(cell, "border-r-0")} />
      <div className="p-2">
        <Button type="submit" size="lg" className="h-[4.25rem] w-full px-8" icon={icon}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
