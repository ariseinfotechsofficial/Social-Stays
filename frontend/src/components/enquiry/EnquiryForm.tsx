"use client";

import { WhatsappLogoIcon } from "@phosphor-icons/react/dist/ssr";
import { useId, useState } from "react";
import type { DateRange } from "react-day-picker";
import { ContactFields } from "@/components/enquiry/ContactFields";
import { DatesField, GuestsField, SelectField } from "@/components/enquiry/fields";
import { useSite } from "@/components/layout/SiteProvider";
import { Button } from "@/components/ui/Button";
import { isTaken, useAvailability } from "@/lib/availability";
import type { EnquiryVilla } from "@/lib/enquiry-villa";
import { NAME_ERROR, PHONE_ERROR, normalisePhone } from "@/lib/phone";
import { nightKey, quoteStay, stayNights } from "@/lib/pricing";
import { lastStay } from "@/lib/stay";
import { cn, formatINR, pluralise } from "@/lib/utils";
import { openWhatsAppEnquiry } from "@/lib/whatsapp";

export type EnquiryPrefill = {
  villa?: EnquiryVilla;
  destination?: string;
  occasion?: string;
};

type Props = EnquiryPrefill & {
  /** Where the form sits, sent with the tracking event */
  placement: string;
  submitLabel?: string;
  className?: string;
  onSubmitted?: () => void;
};

/**
 * The enquiry flow from the brief: destination, dates, guests, occasion, plus a compulsory name and
 * mobile → saved to the admin's Enquiries → opens WhatsApp with a pre-filled message.
 * Starts with whatever the guest last searched for. For a villa, taken nights can't be picked and the
 * price of the chosen dates is shown (when the team shows that villa's price).
 */
export function EnquiryForm({ villa, destination, occasion, placement, submitLabel, className, onSubmitted }: Props) {
  const id = useId();
  const site = useSite();
  const e = site.enquiry;
  const maxGuests = villa?.maxGuests ?? 30;
  const [dest, setDest] = useState(() => destination ?? site.destinations.find((d) => d.slug === lastStay().destination)?.name ?? "");
  const [range, setRange] = useState<DateRange | undefined>(() => lastStay().range);
  const [guests, setGuests] = useState(() => Math.min(lastStay().guests, maxGuests));
  const [occ, setOcc] = useState(() => occasion ?? lastStay().occasion);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [errors, setErrors] = useState<{ name?: string; phone?: string }>({});

  const nights = range?.from ? stayNights(range.from, range.to) : [];
  const availability = useAvailability(Boolean(villa), range?.from ? `${nightKey(range.from)}/${nights.length}` : "");
  const blocked = villa ? availability.nights[villa.slug] : undefined;
  const taken = isTaken(blocked, nights);
  const quote = villa && range?.to && !taken ? quoteStay(villa, nights) : null;

  const submit = (ev: React.FormEvent) => {
    ev.preventDefault();
    const cleanName = name.trim();
    const mobile = normalisePhone(phone);
    const next = { name: cleanName.length < 2 ? NAME_ERROR : undefined, phone: mobile ? undefined : PHONE_ERROR };
    setErrors(next);
    if (next.name || !mobile) {
      document.getElementById(`${id}-${next.name ? "name" : "phone"}`)?.focus();
      return;
    }
    if (taken) {
      document.getElementById(`${id}-dates`)?.focus();
      return;
    }
    openWhatsAppEnquiry(
      {
        villa: villa ? { name: villa.name, slug: villa.slug, destination: villa.destination } : undefined,
        destination: villa ? undefined : dest || undefined,
        checkIn: range?.from,
        checkOut: range?.to,
        guests: guests || undefined,
        occasion: occ || undefined,
        name: cleanName,
        phone: `+91${mobile}`,
      },
      placement,
      villa?.whatsappNumber || site.whatsappNumber,
      site.name,
    );
    onSubmitted?.();
  };

  const cell = "px-4 py-3 border-b border-line";

  return (
    <form onSubmit={submit} noValidate className={cn("flex flex-col bg-white", className)} aria-label={villa ? `Enquire about ${villa.name}` : "Check availability"}>
      {!villa && (
        <SelectField
          id={`${id}-dest`}
          label={e.destinationLabel || "Destination"}
          value={dest}
          onChange={setDest}
          options={site.destinations.map((d) => ({ value: d.name, label: d.name }))}
          placeholder={e.destinationPlaceholder || "Anywhere near Indore"}
          className={cell}
        />
      )}
      <DatesField id={`${id}-dates`} range={range} onChange={setRange} unavailable={blocked} className={cell} />
      <GuestsField id={`${id}-guests`} value={guests} onChange={setGuests} max={maxGuests} className={cell} />
      <SelectField
        id={`${id}-occasion`}
        label={e.occasionLabel || "Occasion"}
        value={occ}
        onChange={setOcc}
        options={e.occasions.map((o) => ({ value: o, label: o }))}
        placeholder={e.occasionPlaceholder || "Just a getaway"}
        className={cell}
      />
      <ContactFields id={id} name={name} phone={phone} onName={setName} onPhone={setPhone} errors={errors} />
      <div aria-live="polite">
        {taken && villa && (
          <p className="mx-4 mt-4 rounded-[6px] bg-error/5 px-3.5 py-2.5 text-[0.875rem] font-medium text-error">{villa.name} is taken on these dates. Please choose other dates.</p>
        )}
        {quote && (
          <div className="mx-4 mt-4 rounded-[6px] bg-sand px-3.5 py-2.5">
            <p className="flex items-baseline justify-between gap-3">
              <span className="text-[0.875rem] text-ink-soft">Total for {pluralise(quote.nights, "night")}</span>
              <span className="type-price text-[1.375rem] leading-none">{formatINR(quote.total)}</span>
            </p>
            <p className="mt-1 text-[0.8125rem] text-ink-soft">
              {quote.lines.map((l) => `${pluralise(l.nights, "night")} × ${formatINR(l.price)}`).join(" + ")}. We confirm the final price on WhatsApp.
            </p>
          </div>
        )}
      </div>
      <div className="p-4 pt-5">
        <Button type="submit" size="lg" className="w-full" icon={<WhatsappLogoIcon weight="regular" className="size-5" />}>
          {submitLabel ?? (e.submitLabel || "Enquire on WhatsApp")}
        </Button>
      </div>
    </form>
  );
}
