import type { Villa } from "@/data/types";
import type { Rates } from "@/lib/pricing";

/** The parts of a villa the enquiry form needs */
export type EnquiryVilla = Rates & { name: string; slug: string; destination: string; maxGuests: number; /** Per-villa WhatsApp number */ whatsappNumber?: string };

export const enquiryVilla = (v: Villa, destination: string): EnquiryVilla => ({
  name: v.name,
  slug: v.slug,
  destination,
  maxGuests: v.guests.max,
  whatsappNumber: v.whatsappNumber,
  priceFrom: v.priceFrom,
  weekendPrice: v.weekendPrice,
  pricePeriods: v.pricePeriods,
});
