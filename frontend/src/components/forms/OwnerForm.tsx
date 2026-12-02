"use client";

import { CheckCircleIcon, CircleNotchIcon, FilmStripIcon, ImageSquareIcon, UploadSimpleIcon, WarningCircleIcon, XIcon } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { WhatsAppLink } from "@/components/layout/ContactLinks";
import type { FormField, OwnerFormDef } from "@/data/types";
import { ApiError, PUBLIC_API, api } from "@/lib/api";
import { describeAttribution, getAttribution } from "@/lib/attribution";
import { track } from "@/lib/analytics";
import { cn } from "@/lib/utils";

const MAX_FILES = 20;
const MAX_MB = 50;
const ACCEPT = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "video/mp4", "video/quicktime"];

type Upload = { id: string; field: string; file: File; status: "queued" | "uploading" | "done" | "failed"; progress: number; src?: string; kind?: "image" | "video" | "file"; error?: string };
type Errors = Record<string, string>;

const inputClass =
  "mt-1.5 w-full rounded-[6px] border border-field/55 bg-sand/35 px-3.5 py-3 text-base text-ink outline-none transition-colors placeholder:text-ink-soft/75 focus:border-gold focus:bg-white focus:ring-1 focus:ring-gold aria-[invalid=true]:border-error sm:text-[0.9375rem]";

/** Phones: one field per row, except quarter-width fields (numbers, rates) which sit two to a row */
const WIDTH: Record<FormField["width"], string> = {
  full: "col-span-12",
  half: "col-span-12 sm:col-span-6",
  third: "col-span-12 sm:col-span-6 lg:col-span-4",
  quarter: "col-span-6 lg:col-span-3",
};

/** Big fields (long text, lists, uploads, agreement) never squeeze to half a phone screen */
const WIDE_WIDTH: Record<FormField["width"], string> = {
  full: "col-span-12",
  half: "col-span-12 sm:col-span-6",
  third: "col-span-12 sm:col-span-6 lg:col-span-4",
  quarter: "col-span-12 sm:col-span-6 lg:col-span-3",
};
const WIDE = new Set(["textarea", "checkboxes", "files", "agreement"]);
const widthOf = (f: FormField) => (WIDE.has(f.type) ? WIDE_WIDTH : WIDTH)[f.width];
/** Checkbox tiles per row, so a narrow column doesn't get four squashed tiles */
const CHECK_COLS: Record<FormField["width"], string> = {
  full: "min-[420px]:grid-cols-2 lg:grid-cols-4",
  half: "min-[420px]:grid-cols-2",
  third: "min-[420px]:grid-cols-2 sm:grid-cols-1",
  quarter: "min-[420px]:grid-cols-2 sm:grid-cols-1",
};

const NUMERIC = new Set(["number", "money"]);
const GROUPED = new Set(["checkboxes", "choice", "yesno", "files", "agreement"]);

const digits = (v: string) => v.replace(/[^\d.]/g, "");
const sizeLabel = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
const id = (key: string) => `of-${key}`;
/** A copy of the errors with these keys taken out */
const without = (errors: Record<string, string>, ...keys: string[]) => Object.fromEntries(Object.entries(errors).filter(([k]) => !keys.includes(k)));
const describedBy = (key: string, error?: string) => (error ? `${id(key)}-error` : undefined);

/** Longest edge the server keeps anyway; shrinking on the phone first makes uploads ~10× faster on mobile data */
const MAX_EDGE = 2560;

/**
 * Phone photos are often 5–12 MB. Resize JPG/PNG/WebP to 2560px JPEG in the browser before sending.
 * Anything the browser can't decode (e.g. HEIC outside Safari), or that doesn't get smaller, goes as it is.
 */
async function shrinkPhoto(file: File): Promise<File> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size < 1.5 * 1024 * 1024) return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.(png|webp|jpe?g)$/i, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}

/** No progress for this long on a mobile connection counts as stalled */
const STALL_MS = 90_000;

/** Sends one file to the API with progress; the form only submits the saved paths. */
function sendFile(file: File, onProgress: (pct: number) => void) {
  return new Promise<{ src: string; kind: "image" | "video" | "file" }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${PUBLIC_API}/api/public/owner-leads/files`);
    // A stalled upload would otherwise hang forever and hold up the form
    let stall = setTimeout(() => xhr.abort(), STALL_MS);
    const restartStall = () => {
      clearTimeout(stall);
      stall = setTimeout(() => xhr.abort(), STALL_MS);
    };
    xhr.upload.onprogress = (e) => {
      restartStall();
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onloadend = () => clearTimeout(stall);
    xhr.onabort = () => reject(new Error("Upload stalled. Check your connection."));
    xhr.onload = () => {
      let body: { error?: string; src?: string; kind?: "image" | "video" | "file" } = {};
      try {
        body = JSON.parse(xhr.responseText);
      } catch {}
      if (xhr.status >= 200 && xhr.status < 300 && body.src) resolve({ src: body.src, kind: body.kind ?? "image" });
      else reject(new Error(body.error || (xhr.status === 413 ? "That file is too large" : "Upload failed")));
    };
    xhr.onerror = () => reject(new Error("Upload failed. Check your connection."));
    const data = new FormData();
    data.append("file", file);
    xhr.send(data);
  });
}

/** Typed amounts and counts: digits with optional ₹, commas, spaces and one decimal point */
const NUMBER_TEXT = /^₹?\s*\d[\d,\s]*(\.\d+)?$/;

/** Client-side check, same rules as the API, with a message that says what to fix */
function check(field: FormField, value: unknown): string | undefined {
  const empty = value === undefined || value === "" || value === false || (Array.isArray(value) && !value.length);
  if (empty) {
    if (!field.required) return;
    switch (field.type) {
      case "agreement":
        return "Tick this box to agree to the terms. The form can't be sent without it.";
      case "files":
        return "Add at least one photo or video.";
      case "checkboxes":
        return "Required. Tick at least one option.";
      case "select":
      case "choice":
      case "yesno":
        return "Required. Please choose an option.";
      case "date":
        return "Required. Please pick a date.";
      case "time":
        return "Required. Please pick a time.";
      default:
        return "Required. Please fill this in.";
    }
  }
  const s = String(value).trim();
  if (field.type === "phone" && (!/^[+\d][\d\s-]*$/.test(s) || s.replace(/\D/g, "").length < 10))
    return "Enter a valid phone number with at least 10 digits, e.g. +91 98765 43210.";
  if (field.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) return "This email doesn't look right. Use the form name@example.com, or leave it empty.";
  if (field.type === "url" && !/^https?:\/\/\S+\.\S+/.test(s))
    return field.key === "mapsLink" ? "Paste the full Google Maps link, starting with https:// (in Maps: Share → Copy link)." : "Paste the full link, starting with https://";
  if (NUMERIC.has(field.type) && !NUMBER_TEXT.test(s)) return field.type === "money" ? "Use numbers only, e.g. 8,000 (no letters like k or lakh)." : "Use numbers only, e.g. 3.";
  if (NUMERIC.has(field.type) && field.required && Number(digits(s)) <= 0) return "Must be more than 0.";
}

function Label({ field, as = "label" }: { field: FormField; as?: "label" | "legend" }) {
  const Tag = as;
  return (
    <Tag {...(as === "label" ? { htmlFor: id(field.key) } : {})} className="text-[0.875rem] font-medium">
      {field.label}
      {field.required && <span aria-hidden> *</span>}
    </Tag>
  );
}

/** Owner listing form on /owners: drawn from the form built in the admin; no sign-in. */
export function OwnerForm({ form, whatsappDisplay, termsHref }: { form: OwnerFormDef; whatsappDisplay: string; termsHref: string }) {
  const fields = form.sections.flatMap((s) => s.fields);
  const agreements = fields.filter((f) => f.type === "agreement");
  const [errors, setErrors] = useState<Errors>({});
  const [agreed, setAgreed] = useState<Record<string, boolean>>({});
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [dragging, setDragging] = useState<string | null>(null);
  const [fileNote, setFileNote] = useState<Record<string, string>>({});
  const [state, setState] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  const [failure, setFailure] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  const fileInputs = useRef<Record<string, HTMLInputElement | null>>({});

  // Uploads run one at a time, so a slow phone connection isn't split across files
  useEffect(() => {
    if (uploads.some((u) => u.status === "uploading")) return;
    const next = uploads.find((u) => u.status === "queued");
    if (!next) return;
    const patch = (p: Partial<Upload>) => setUploads((list) => list.map((u) => (u.id === next.id ? { ...u, ...p } : u)));
    patch({ status: "uploading" });
    shrinkPhoto(next.file)
      .then((file) => sendFile(file, (progress) => patch({ progress })))
      .then((saved) => patch({ status: "done", progress: 100, src: saved.src, kind: saved.kind }))
      .catch((err: Error) => patch({ status: "failed", error: err.message }));
  }, [uploads]);

  const addFiles = (field: string, list: FileList | null) => {
    if (!list?.length) return;
    const notes: string[] = [];
    const room = MAX_FILES - uploads.filter((u) => u.field === field).length;
    const picked = Array.from(list).filter((f) => {
      if (!ACCEPT.includes(f.type)) return notes.push(`${f.name} isn't a JPG, PNG or MP4.`) && false;
      if (f.size > MAX_MB * 1024 * 1024) return notes.push(`${f.name} is over ${MAX_MB} MB. Send a shorter clip, or share it on WhatsApp.`) && false;
      return true;
    });
    if (picked.length > room) notes.push(`Up to ${MAX_FILES} files. ${picked.length - Math.max(room, 0)} not added.`);
    setFileNote((n) => ({ ...n, [field]: notes.join(" ") }));
    setUploads((u) => [...u, ...picked.slice(0, Math.max(room, 0)).map((file) => ({ id: `${file.name}-${file.size}-${Math.random().toString(36).slice(2)}`, field, file, status: "queued" as const, progress: 0 }))]);
    const input = fileInputs.current[field];
    if (input) input.value = "";
    if (picked.length) clearFileErrors(field);
  };

  const clearFileErrors = (field: string) => setErrors((e) => without(e, "_files", field));
  const retry = (uid: string) => {
    setUploads((list) => list.map((u) => (u.id === uid ? { ...u, status: "queued", progress: 0, error: undefined } : u)));
    clearFileErrors(uploads.find((u) => u.id === uid)?.field ?? "");
  };
  const remove = (uid: string) => {
    setUploads((list) => list.filter((u) => u.id !== uid || u.status === "uploading"));
    clearFileErrors(uploads.find((u) => u.id === uid)?.field ?? "");
  };

  const uploading = uploads.some((u) => u.status === "queued" || u.status === "uploading");
  const uploadsDone = uploads.filter((u) => u.status === "done").length;
  const allAgreed = agreements.every((f) => agreed[f.key]);
  // Pressing Submit while files are still uploading sends the form as soon as they finish
  const [sendWhenUploaded, setSendWhenUploaded] = useState(false);
  useEffect(() => {
    if (!sendWhenUploaded || uploading) return;
    const t = setTimeout(() => {
      setSendWhenUploaded(false);
      formRef.current?.requestSubmit();
    }, 0);
    return () => clearTimeout(t);
  }, [sendWhenUploaded, uploading]);

  const collect = (formData: FormData) => {
    const values: Record<string, unknown> = {};
    for (const f of fields) {
      if (f.type === "checkboxes") values[f.key] = formData.getAll(f.key).map(String);
      else if (f.type === "agreement") values[f.key] = Boolean(agreed[f.key]);
      else if (f.type === "files") values[f.key] = uploads.filter((u) => u.field === f.key && u.status === "done" && u.src).map((u) => ({ src: u.src, name: u.file.name, kind: u.kind ?? "image", size: u.file.size }));
      else {
        const v = String(formData.get(f.key) ?? "").trim();
        values[f.key] = v;
      }
    }
    return values;
  };

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const values = collect(new FormData(e.currentTarget));
    const next: Errors = {};
    for (const f of fields) {
      const err = check(f, values[f.key]);
      if (err) next[f.key] = err;
    }
    // A failed file would otherwise be dropped without the owner noticing
    if (uploads.some((u) => u.status === "failed")) next._files = "Some files didn't upload. Tap “Try again” or remove them.";
    setErrors(next);
    if (Object.keys(next).length) {
      requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>("[aria-invalid=true], [data-error=true]")?.focus());
      return;
    }
    if (uploading) {
      setSendWhenUploaded(true);
      return;
    }

    setState("sending");
    setFailure("");
    try {
      const a = getAttribution();
      await api("/owner-leads", {
        method: "POST",
        json: {
          // Amounts are checked as typed above, then sent as plain numbers
          answers: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, NUMERIC.has(fields.find((x) => x.key === k)?.type ?? "") ? digits(String(v)) : v])),
          source: describeAttribution(a),
          page: window.location.pathname,
          attribution: { source: a.source, medium: a.medium, campaign: a.campaign, landing: a.landingPage, label: describeAttribution(a) },
        },
      });
      track("owner_lead", { property_type: String(values.propertyType ?? "") });
      setState("sent");
      formRef.current?.closest("section")?.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (err) {
      // Server-side field errors (same rules) land on the same fields
      if (err instanceof ApiError && err.details) {
        setErrors(Object.fromEntries(Object.entries(err.details).map(([k, v]) => [k, v[0]])));
        setState("idle");
        requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>("[aria-invalid=true], [data-error=true]")?.focus());
        return;
      }
      setFailure(
        err instanceof ApiError
          ? err.status === 429
            ? "Too many attempts from this connection. Wait 10 minutes and try again, or send your details on WhatsApp."
            : `The server couldn't save your form (${err.message}). Please try again, or send your details on WhatsApp.`
          : "Your form didn't reach us. Check your internet connection and press the button again. Your answers are still here.",
      );
      setState("failed");
    }
  };

  if (state === "sent") {
    return (
      <div className="rounded-[16px] border border-line bg-white p-6 sm:p-10" role="status">
        <CheckCircleIcon weight="light" className="size-12 text-gold" />
        <h2 className="type-display-m mt-5">{form.successTitle}</h2>
        {form.successBody && <p className="mt-3 leading-relaxed text-ink-soft">{form.successBody}</p>}
      </div>
    );
  }

  /** Scrolls to a field and puts the cursor in it */
  const jumpTo = (key: string) => {
    const form = formRef.current;
    if (!form) return;
    const k = CSS.escape(key);
    const el = form.querySelector<HTMLElement>(`#${CSS.escape(id(key))}`) ?? form.querySelector<HTMLElement>(`[data-field="${k}"] input, [data-field="${k}"] button`);
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
    el?.focus({ preventScroll: true });
  };

  /** Once a field has an error, re-check it as the owner types, so the message goes away when it is fixed */
  const recheck = (key: string) => {
    if (!key || !(key in errors) || !formRef.current) return;
    const field = fields.find((x) => x.key === key);
    if (!field) return;
    const message = check(field, collect(new FormData(formRef.current))[key]);
    setErrors((e) => {
      const next = { ...e };
      if (message) next[key] = message;
      else delete next[key];
      return next;
    });
  };

  const renderField = (f: FormField, sectionTitle: string, alone: boolean) => {
    const error = errors[f.key];
    const errorLine = error && (
      <p id={`${id(f.key)}-error`} className="mt-1.5 text-[0.8125rem] font-medium text-error">
        {error}
      </p>
    );
    // The upload box shows its help inside; agreements have none
    const help = f.help && f.type !== "agreement" && f.type !== "files" && <p className="mt-0.5 text-[0.8125rem] text-ink-soft">{f.help}</p>;
    const common = { id: id(f.key), name: f.key, "aria-invalid": !!error, "aria-describedby": describedBy(f.key, error), placeholder: f.placeholder || undefined };

    if (GROUPED.has(f.type)) {
      let body: React.ReactNode;
      if (f.type === "choice" || f.type === "yesno") {
        const options = f.type === "yesno" ? ["Yes", "No"] : f.options;
        body = (
          <div className="mt-2 flex flex-wrap gap-2.5">
            {options.map((o, i) => (
              <label key={o} className="cursor-pointer">
                <input type="radio" name={f.key} value={o} defaultChecked={f.defaultValue === o} data-error={i === 0 && !!error} aria-describedby={describedBy(f.key, error)} className="peer sr-only" />
                <span className="inline-flex h-11 items-center rounded-full border border-field/55 bg-sand/35 px-5 text-[0.9375rem] font-semibold transition-colors peer-checked:border-ink peer-checked:bg-ink peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-gold hover:border-ink sm:px-6">
                  {o}
                </span>
              </label>
            ))}
          </div>
        );
      } else if (f.type === "checkboxes") {
        body = (
          <div className={cn("mt-2 grid grid-cols-1 gap-2.5", CHECK_COLS[f.width])}>
            {f.options.map((o, i) => (
              <label key={o} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-[6px] border border-field/40 bg-sand/35 px-3.5 py-2.5 text-[0.875rem] leading-snug transition-colors hover:border-gold has-checked:border-gold has-checked:bg-sand-deep/60">
                <input type="checkbox" name={f.key} value={o} defaultChecked={f.defaultValue === o} data-error={i === 0 && !!error} className="size-4 shrink-0 accent-gold" />
                {o}
              </label>
            ))}
          </div>
        );
      } else if (f.type === "agreement") {
        const [before, after = null] = f.label.split("{terms}");
        body = (
          <label className={cn("flex cursor-pointer items-start gap-3.5 rounded-[8px] border bg-sand/35 px-4 py-4 text-[0.9375rem] leading-relaxed", error ? "border-error" : "border-field/40")}>
            <input
              type="checkbox"
              checked={Boolean(agreed[f.key])}
              onChange={(e) => {
                const on = e.target.checked;
                setAgreed((a) => ({ ...a, [f.key]: on }));
                if (on) setErrors((e) => without(e, f.key));
              }}
              data-error={!!error}
              aria-describedby={describedBy(f.key, error)}
              className="mt-1 size-4.5 shrink-0 accent-gold"
            />
            <span>
              {before}
              {after !== null && (
                <>
                  <Link href={termsHref} target="_blank" className="font-semibold text-gold-deep underline underline-offset-2">
                    Partner Terms &amp; Conditions
                  </Link>
                  {after}
                </>
              )}
            </span>
          </label>
        );
      } else {
        const mine = uploads.filter((u) => u.field === f.key);
        body = (
          <>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(f.key);
              }}
              onDragLeave={() => setDragging(null)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(null);
                addFiles(f.key, e.dataTransfer.files);
              }}
              className={cn("mt-2 rounded-[8px] border border-dashed border-brass bg-sand/60 transition-colors", dragging === f.key && "border-gold bg-sand-deep", error && "border-error")}
            >
              <button
                type="button"
                onClick={() => fileInputs.current[f.key]?.click()}
                disabled={mine.length >= MAX_FILES}
                data-error={!!error || (!!errors._files && f === fields.find((x) => x.type === "files"))}
                className="flex w-full flex-col items-center px-4 py-7 text-center disabled:opacity-60 sm:py-8"
              >
                <UploadSimpleIcon className="size-7 text-gold" />
                <span className="mt-2.5 font-semibold">{f.placeholder || "Tap to upload photos & videos"}</span>
                <span className="mt-1 text-[0.8125rem] text-ink-soft">
                  Up to {MAX_FILES} files · JPG, PNG, MP4 (up to {MAX_MB} MB each)
                  {f.help ? ` · ${f.help}` : ""}
                </span>
              </button>
              <input
                ref={(el) => {
                  fileInputs.current[f.key] = el;
                }}
                type="file"
                multiple
                accept={ACCEPT.join(",")}
                className="sr-only"
                tabIndex={-1}
                aria-hidden
                onChange={(e) => addFiles(f.key, e.target.files)}
              />
            </div>
            {fileNote[f.key] && <p className="mt-2 text-[0.8125rem] text-error">{fileNote[f.key]}</p>}
            {mine.length > 0 && (
              // grid-cols-1 (minmax(0, 1fr)) and min-w-0 let long phone file names truncate instead of stretching the row
              <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {mine.map((u) => {
                  const Icon = u.file.type.startsWith("video/") ? FilmStripIcon : ImageSquareIcon;
                  return (
                    <li key={u.id} className="flex min-w-0 items-center gap-3 rounded-[6px] border border-line px-3 py-2.5">
                      {u.status === "failed" ? <WarningCircleIcon className="size-5 shrink-0 text-error" /> : <Icon className="size-5 shrink-0 text-gold" />}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[0.875rem] font-medium" title={u.file.name}>
                          {u.file.name}
                        </p>
                        {u.status === "failed" ? (
                          <p className="text-[0.75rem] text-error">
                            {u.error}{" "}
                            <button type="button" onClick={() => retry(u.id)} className="font-semibold underline underline-offset-2">
                              Try again
                            </button>
                          </p>
                        ) : u.status === "done" ? (
                          <p className="text-[0.75rem] text-ink-soft">{sizeLabel(u.file.size)} · Uploaded</p>
                        ) : (
                          <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-sand-deep" role="progressbar" aria-valuenow={u.progress} aria-valuemin={0} aria-valuemax={100} aria-label={`Uploading ${u.file.name}`}>
                            <div className="h-full bg-gold transition-[width] duration-300" style={{ width: `${u.progress}%` }} />
                          </div>
                        )}
                      </div>
                      {u.status !== "uploading" && (
                        <button type="button" onClick={() => remove(u.id)} aria-label={`Remove ${u.file.name}`} className="grid size-9 shrink-0 place-items-center rounded-full text-ink-soft hover:bg-sand hover:text-ink">
                          <XIcon className="size-4" />
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {errors._files && f === fields.find((x) => x.type === "files") && <p className="mt-2 text-[0.8125rem] font-medium text-error">{errors._files}</p>}
          </>
        );
      }
      // A question that repeats its section heading, or is the section's only question, keeps its label for screen readers only
      const quiet = alone || f.label.trim().toLowerCase() === sectionTitle.trim().toLowerCase();
      return (
        <fieldset key={f.key} data-field={f.key} className={cn("min-w-0", widthOf(f))}>
          {f.type !== "agreement" && (quiet ? <legend className="sr-only">{f.label}</legend> : <Label field={f} as="legend" />)}
          {help}
          {body}
          {errorLine}
        </fieldset>
      );
    }

    let control: React.ReactNode;
    if (f.type === "textarea") control = <textarea {...common} rows={3} defaultValue={f.defaultValue} className={cn(inputClass, "resize-y")} />;
    else if (f.type === "select")
      control = (
        <select {...common} defaultValue={f.defaultValue} className={cn(inputClass, "appearance-auto pr-3")}>
          <option value="">{f.placeholder || "Select"}</option>
          {f.options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      );
    else {
      const type = { phone: "tel", email: "email", url: "url", date: "date", time: "time" }[f.type as string] ?? "text";
      const inputMode = NUMERIC.has(f.type) ? "numeric" : f.type === "phone" ? "tel" : f.type === "email" ? "email" : f.type === "url" ? "url" : undefined;
      const autoComplete = f.type === "phone" ? "tel" : f.type === "email" ? "email" : f.key === "name" ? "name" : undefined;
      control = <input {...common} type={type} inputMode={inputMode} autoComplete={autoComplete} defaultValue={f.defaultValue} className={inputClass} />;
    }
    // Column flex keeps the boxes in a row level when one label wraps to two lines on a phone
    return (
      <div key={f.key} className={cn("flex min-w-0 flex-col", widthOf(f))}>
        <Label field={f} />
        {help}
        <div className="mt-auto">{control}</div>
        {errorLine}
      </div>
    );
  };

  const [qBefore, qAfter = null] = form.questionsText.split("{number}");

  return (
    <form ref={formRef} onSubmit={submit} onChange={(e) => recheck((e.target as unknown as HTMLInputElement).name)} noValidate className="rounded-[16px] border border-line bg-white p-4 min-[400px]:p-5 sm:p-8">
      {form.sections.map((s, i) => (
        <section key={s.id} className={cn("min-w-0", i > 0 && "mt-7 border-t border-line pt-7 sm:mt-8 sm:pt-8")}>
          <h2 className="font-display text-[1.5rem] leading-tight font-medium sm:text-[1.75rem]">
            {i + 1}. {s.title}
          </h2>
          {s.intro && <p className="mt-1 text-[0.875rem] text-ink-soft">{s.intro}</p>}
          {s.fields.length > 0 && <div className="mt-4 grid grid-cols-12 gap-x-3 gap-y-4 sm:gap-x-4">{s.fields.map((f) => renderField(f, s.title, s.fields.length === 1))}</div>}
        </section>
      ))}

      {state === "failed" && (
        <p className="mt-6 rounded-[8px] bg-error/8 px-4 py-3 text-[0.9375rem] font-medium text-error" role="alert">
          {failure}
        </p>
      )}
      <button
        type="submit"
        disabled={!allAgreed || state === "sending" || sendWhenUploaded}
        className="mt-6 flex min-h-14 w-full items-center justify-center gap-2.5 rounded-[8px] bg-ink px-4 py-3 text-base font-semibold text-white transition-colors hover:bg-night disabled:cursor-not-allowed disabled:bg-sand-deep disabled:text-ink-soft"
      >
        {(state === "sending" || sendWhenUploaded) && <CircleNotchIcon className="size-5 animate-spin" />}
        {state === "sending" ? "Sending" : sendWhenUploaded ? `Uploading files (${uploadsDone} of ${uploads.length})…` : form.submitLabel}
      </button>
      {/* Feedback right under the button, so a press never looks like nothing happened */}
      {sendWhenUploaded ? (
        <p className="mt-2 text-center text-[0.8125rem] text-ink-soft" role="status">
          Your form sends by itself once the files finish. Keep this page open.
        </p>
      ) : Object.keys(errors).length > 0 ? (
        <div className="mt-3 rounded-[8px] bg-error/8 px-4 py-3 text-[0.875rem] text-error" role="alert">
          <p className="font-semibold">
            {Object.keys(errors).length === 1 ? "One thing needs fixing before we can send this:" : `${Object.keys(errors).length} things need fixing before we can send this:`}
          </p>
          <ul className="mt-1.5 list-disc space-y-1 pl-5">
            {Object.entries(errors).map(([key, message]) => {
              const field = fields.find((x) => x.key === key);
              return (
                <li key={key}>
                  <button type="button" onClick={() => jumpTo(field ? key : fields.find((x) => x.type === "files")?.key ?? key)} className="text-left font-semibold underline underline-offset-2">
                    {field ? (field.type === "agreement" ? "Agreement" : field.label) : "Photos & videos"}
                  </button>
                  : {message}
                </li>
              );
            })}
          </ul>
        </div>
      ) : uploading && allAgreed ? (
        <p className="mt-2 text-center text-[0.8125rem] text-ink-soft">
          Files uploading ({uploadsDone} of {uploads.length}). You can submit now; it sends when they finish.
        </p>
      ) : (
        !allAgreed && agreements.length > 0 && <p className="mt-2 text-center text-[0.8125rem] text-ink-soft">Tick the agreement above to submit.</p>
      )}
      {form.questionsText && (
        <p className="mt-4 text-center text-[0.8125rem] text-ink-soft">
          {qBefore}
          {qAfter !== null && (
            <>
              <WhatsAppLink placement="owners_form" message={form.message} className="font-semibold whitespace-nowrap text-gold-deep underline-offset-2 hover:underline">
                {whatsappDisplay}
              </WhatsAppLink>
              {qAfter}
            </>
          )}
        </p>
      )}
    </form>
  );
}
