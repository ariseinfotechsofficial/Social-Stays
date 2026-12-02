"use client";

import type { ReactNode } from "react";
import { LeadsInbox, type Lead, type LeadsConfig } from "@admin/components/leads/LeadsInbox";
import { mediaUrl } from "@admin/lib/api";
import { formatINR } from "@admin/lib/utils";

type OwnerFile = { src: string; name?: string; kind?: "image" | "video" | "file"; size?: number };
type Answer = { key: string; label: string; type: string; value: unknown };

/** Empty for missing values, so the detail list skips them */
const s = (v: unknown) => (v === undefined || v === null ? "" : String(v));
const answersOf = (l: Lead) => (l.answers as Answer[] | undefined) ?? [];
const answer = (l: Lead, key: string) => answersOf(l).find((a) => a.key === key)?.value;

// Old short-form leads have location and rooms instead of answers
const place = (l: Lead) => s(answer(l, "area")) || s(l.location);
const property = (l: Lead) => s(answer(l, "propertyName"));

function Files({ files }: { files: OwnerFile[] }) {
  return (
    <ul className="grid grid-cols-3 gap-2">
      {files.map((f) => (
        <li key={f.src}>
          <a href={mediaUrl(f.src)} target="_blank" rel="noopener noreferrer" download={f.name} className="block overflow-hidden rounded-[6px] border border-line">
            {f.kind === "image" ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={mediaUrl(f.src)} alt={f.name ?? ""} className="aspect-square w-full object-cover" loading="lazy" />
            ) : (
              <span className="grid aspect-square place-items-center bg-sand p-2 text-center text-[0.75rem] break-all">
                {f.kind === "video" ? "▶ " : ""}
                {f.name ?? "File"}
              </span>
            )}
          </a>
        </li>
      ))}
    </ul>
  );
}

/** Shows an answer the way it was asked */
function show(a: Answer): ReactNode {
  const v = a.value;
  if (v === undefined || v === null || v === "") return "";
  switch (a.type) {
    case "files":
      return Array.isArray(v) && v.length ? <Files files={v as OwnerFile[]} /> : "";
    case "checkboxes":
      return Array.isArray(v) ? v.join(", ") : s(v);
    case "money":
      return typeof v === "number" ? formatINR(v) : s(v);
    case "url":
      return (
        <a href={s(v)} target="_blank" rel="noopener noreferrer" className="break-all text-gold-deep underline">
          {s(v)}
        </a>
      );
    case "email":
      return (
        <a href={`mailto:${s(v)}`} className="text-gold-deep underline">
          {s(v)}
        </a>
      );
    case "agreement":
      return v === true ? "Agreed" : "";
    default:
      return s(v);
  }
}

const config: LeadsConfig = {
  endpoint: "/admin/owner-leads",
  title: "Owner leads",
  description: "Owners who filled in the listing form on Partner with us. The questions are set under Owner form.",
  statuses: [
    { value: "new", label: "New", tone: "gold" },
    { value: "contacted", label: "Contacted", tone: "info" },
    { value: "visit-planned", label: "Visit planned", tone: "warn" },
    { value: "onboarded", label: "Onboarded", tone: "success" },
    { value: "not-a-fit", label: "Not a fit", tone: "neutral" },
  ],
  columns: [
    {
      label: "Owner",
      render: (l) => (
        <span>
          <span className="font-semibold">{s(l.name)}</span>
          {property(l) && <span className="block text-[0.8125rem] text-ink-soft">{property(l)}</span>}
        </span>
      ),
    },
    { label: "Area", render: (l) => <span className="text-ink-soft">{[s(answer(l, "propertyType")), place(l)].filter(Boolean).join(" · ")}</span> },
    { label: "Bedrooms", render: (l) => <span className="tabular-nums">{s(answer(l, "bedrooms") ?? l.rooms)}</span> },
    { label: "Phone", render: (l) => <span className="tabular-nums text-ink-soft">{s(l.phone)}</span> },
  ],
  details: (l) => {
    const answers = answersOf(l);
    // Every question as it read when the owner sent the form, in form order
    const rows: [string, ReactNode][] = answers.length
      ? answers.filter((a) => a.type !== "agreement").map((a) => [a.label, show(a)] as [string, ReactNode])
      : [
          ["Name", s(l.name)],
          ["WhatsApp", s(l.phone)],
        ];
    if (l.agreedAt) rows.push(["Agreed to terms", new Date(String(l.agreedAt)).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })]);
    // Old short form
    rows.push(
      ["Location", s(l.location)],
      ["Bedrooms", answers.length ? "" : s(l.rooms)],
      [
        "Photos link",
        l.photos ? (
          <a href={s(l.photos)} target="_blank" rel="noopener noreferrer" className="text-gold-deep underline">
            Open photos
          </a>
        ) : (
          ""
        ),
      ],
      ["Message", s(l.note)],
      ["Source", s(l.source)],
    );
    return rows;
  },
  whatsappText: (l) => `Hello ${s(l.name).split(" ")[0]}, this is Social Stays. Thank you for telling us about ${property(l) || "your property"}${place(l) ? ` in ${place(l)}` : ""}.`,
};

export default function OwnerLeadsPage() {
  return <LeadsInbox config={config} />;
}
