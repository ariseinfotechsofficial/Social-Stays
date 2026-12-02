import { OWNER_FORM_OPTIONS } from "./company.js";

type Width = "full" | "half" | "third" | "quarter";
type Field = {
  key: string;
  type: string;
  label: string;
  help?: string;
  placeholder?: string;
  required?: boolean;
  options?: string[];
  width?: Width;
  defaultValue?: string;
  role?: "name" | "phone" | "agreement";
};
type Section = { id: string; title: string; intro?: string; fields: Field[] };

/**
 * The owner listing form as the client designed it (Onboarding Form.pdf). It is the starting point
 * of the admin's Owner form builder; after that the admin owns it.
 */
export function defaultOwnerForm(areas: string[] = ["Jaam Gate", "Mandu", "Omkareshwar", "Ujjain"]) {
  const o = OWNER_FORM_OPTIONS;
  const sections: Section[] = [
    {
      id: "listing",
      title: "What are you listing?",
      fields: [{ key: "propertyType", type: "choice", label: "Property type", options: ["Villa", "Farmstay", "Homestay"], defaultValue: "Villa", required: true }],
    },
    {
      id: "owner",
      title: "Owner details",
      fields: [
        { key: "name", type: "text", label: "Full name", placeholder: "As on your ID", required: true, width: "third", role: "name" },
        { key: "phone", type: "phone", label: "WhatsApp number", placeholder: "+91 98765 43210", required: true, width: "third", role: "phone" },
        { key: "email", type: "email", label: "Email", placeholder: "you@example.com", width: "third" },
        { key: "role", type: "select", label: "You are the", options: o.roles, defaultValue: o.roles[0], width: "third" },
      ],
    },
    {
      id: "property",
      title: "Property & location",
      fields: [
        { key: "propertyName", type: "text", label: "Property name", placeholder: "e.g. Amrai Farm Stay", required: true, width: "third" },
        { key: "area", type: "select", label: "Area", options: [...areas, "Other"], required: true, width: "third" },
        { key: "mapsLink", type: "url", label: "Google Maps link", placeholder: "Paste the location pin", required: true, width: "third" },
        { key: "driveTime", type: "select", label: "Drive time from Indore", options: o.driveTimes, width: "third" },
        { key: "address", type: "textarea", label: "Full address", placeholder: "Village / road, landmark, pin code" },
      ],
    },
    {
      id: "space",
      title: "Space & capacity",
      fields: [
        { key: "bedrooms", type: "number", label: "Bedrooms", placeholder: "3", required: true, width: "quarter" },
        { key: "bathrooms", type: "number", label: "Bathrooms", placeholder: "3", required: true, width: "quarter" },
        { key: "maxGuests", type: "number", label: "Max guests (overnight)", placeholder: "12", required: true, width: "quarter" },
        { key: "maxEventGuests", type: "number", label: "Max guests (day events)", placeholder: "50", width: "quarter" },
        { key: "landArea", type: "text", label: "Total land / built area", placeholder: "e.g. 2 acres / 3,500 sq ft", width: "quarter" },
        { key: "caretaker", type: "select", label: "Caretaker on site?", options: o.caretaker, width: "quarter" },
      ],
    },
    {
      id: "amenities",
      title: "Amenities",
      intro: "Tick everything guests can use.",
      fields: [
        { key: "amenities", type: "checkboxes", label: "Amenities", options: o.amenities },
        { key: "special", type: "text", label: "Anything special?", placeholder: "River view, mango orchard, cricket pitch…" },
      ],
    },
    {
      id: "pricing",
      title: "Pricing & availability",
      fields: [
        { key: "weekdayRate", type: "money", label: "Weekday rate / night (₹)", placeholder: "8,000", required: true, width: "quarter" },
        { key: "weekendRate", type: "money", label: "Weekend rate / night (₹)", placeholder: "12,000", required: true, width: "quarter" },
        { key: "minRate", type: "money", label: "Minimum rate you accept (₹)", placeholder: "7,000", required: true, width: "quarter" },
        { key: "deposit", type: "money", label: "Security deposit (₹)", placeholder: "5,000", width: "quarter" },
        { key: "checkIn", type: "time", label: "Check-in time", defaultValue: "13:00", width: "quarter" },
        { key: "checkOut", type: "time", label: "Check-out time", defaultValue: "11:00", width: "quarter" },
        { key: "blockedDates", type: "text", label: "Dates kept for your family", help: "Festivals, weekends or months you usually block.", placeholder: "e.g. Diwali week, first Sunday of every month" },
      ],
    },
    {
      id: "rules",
      title: "House rules",
      fields: [
        { key: "alcohol", type: "select", label: "Alcohol", options: o.rules, width: "third" },
        { key: "loudMusic", type: "select", label: "Loud music after 10 pm", options: o.rules, width: "third" },
        { key: "unmarriedCouples", type: "select", label: "Unmarried couples", options: o.rules, width: "third" },
        { key: "otherRules", type: "textarea", label: "Other rules", placeholder: "Smoking, outside food, decorations, visitors…" },
      ],
    },
    {
      id: "photos",
      title: "Photos & documents",
      fields: [
        { key: "photos", type: "files", label: "Upload photos & videos", help: "Phone photos are fine" },
        { key: "listingLink", type: "url", label: "Instagram / Airbnb / Google listing link", placeholder: "Optional", width: "half" },
        { key: "tourismRegistration", type: "select", label: "MP Tourism homestay / farmstay registration", options: o.tourism, width: "half" },
        { key: "heardVia", type: "select", label: "How did you hear about us?", options: o.heard },
      ],
    },
    {
      id: "agreement",
      title: "Agreement",
      intro: "Your final partnership terms are set out in the MOU we sign with you after our property visit.",
      fields: [
        {
          key: "agreed",
          type: "agreement",
          label: "I agree to list my property on Social Stays and accept the {terms}. I will abide by the terms of the MOU.",
          help: "{terms} becomes a link to the Partner Terms & Conditions page",
          required: true,
          role: "agreement",
        },
      ],
    },
  ];

  return {
    sections: sections.map((s) => ({
      ...s,
      intro: s.intro ?? "",
      hidden: false,
      fields: s.fields.map((f) => ({ help: "", placeholder: "", required: false, hidden: false, options: [], width: "full" as Width, defaultValue: "", role: null, ...f })),
    })),
    submitLabel: "Submit property for listing",
    successTitle: "Thank you, we have your property",
    successBody: "Our partner team will WhatsApp you within 24 hours to talk about your property and arrange a visit.",
    questionsText: "Questions? WhatsApp our owner team on {number}",
    message: "Hello Social Stays, I own a property near Indore and have a question about listing it with you.",
  };
}
