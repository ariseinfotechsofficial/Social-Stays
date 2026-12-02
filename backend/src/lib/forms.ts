import { z } from "zod";
import { FIELD_WIDTHS, FORM_FIELD_TYPES, LOCKED_ROLES, type FormFieldType, type LockedRole } from "../models/forms.js";
import { HttpError, slugify } from "./http.js";

export type Field = {
  key: string;
  type: FormFieldType;
  label: string;
  help: string;
  placeholder: string;
  required: boolean;
  hidden: boolean;
  options: string[];
  width: (typeof FIELD_WIDTHS)[number];
  defaultValue: string;
  role: LockedRole | null;
};
export type Section = { id: string; title: string; intro: string; hidden: boolean; fields: Field[] };
export type FormDef = { sections: Section[]; submitLabel: string; successTitle: string; successBody: string; questionsText: string; message: string };

export type StoredFile = { src: string; name: string; kind: "image" | "video" | "file"; size: number };
export type Answer = { key: string; label: string; type: FormFieldType; value: unknown };

export const MAX_FILES_PER_FIELD = 20;
const CHOICE_TYPES: FormFieldType[] = ["select", "checkboxes", "choice"];

/** Fields a visitor actually sees: hidden sections and fields are skipped (locked fields never hide) */
export const visibleFields = (def: FormDef) => def.sections.flatMap((s) => (s.hidden ? s.fields.filter((f) => f.role) : s.fields.filter((f) => !f.hidden || f.role)));

const isEmpty = (v: unknown) => v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0) || v === false;

const FileSchema = z.object({
  src: z.string().startsWith("/uploads/owner-leads/").max(300),
  name: z.string().max(200).default(""),
  kind: z.enum(["image", "video", "file"]).default("image"),
  size: z.number().min(0).default(0),
});

/** Checks one answer against its field; returns the cleaned value or an error message */
function check(field: Field, raw: unknown): { value?: unknown; error?: string } {
  const label = field.label.replace(/\{terms\}/g, "terms");
  if (isEmpty(raw)) return field.required || field.role ? { error: field.type === "agreement" ? "Tick the box to continue." : CHOICE_TYPES.includes(field.type) || field.type === "yesno" ? `Choose an option for “${label}”.` : `Fill in “${label}”.` } : {};

  const str = typeof raw === "string" ? raw.trim() : typeof raw === "number" ? String(raw) : null;
  switch (field.type) {
    case "text":
    case "textarea": {
      if (str === null) return { error: "Enter text." };
      const max = field.type === "text" ? 500 : 5000;
      return str.length > max ? { error: `Keep it under ${max} characters.` } : { value: str };
    }
    case "number":
    case "money": {
      const n = Number(String(raw).replace(/[,\s₹]/g, ""));
      if (!Number.isFinite(n) || n < 0 || n > 1_000_000_000) return { error: "Enter a number." };
      return { value: n };
    }
    case "phone":
      return str && /^[+\d][\d\s-]{9,19}$/.test(str) ? { value: str } : { error: "Enter a 10-digit number." };
    case "email":
      return str && z.email().max(160).safeParse(str).success ? { value: str } : { error: "Enter a valid email." };
    case "url":
      return str && /^https?:\/\/\S+$/.test(str) && str.length <= 1000 ? { value: str } : { error: "Paste a full link starting with https://" };
    case "date":
      return str && /^\d{4}-\d{2}-\d{2}$/.test(str) ? { value: str } : { error: "Choose a date." };
    case "time":
      return str && /^\d{2}:\d{2}$/.test(str) ? { value: str } : { error: "Choose a time." };
    case "select":
    case "choice":
      return str && field.options.includes(str) ? { value: str } : { error: "Choose one of the options." };
    case "yesno":
      return str === "Yes" || str === "No" ? { value: str } : { error: "Choose yes or no." };
    case "checkboxes": {
      const list = Array.isArray(raw) ? raw.map(String) : [];
      return list.every((v) => field.options.includes(v)) ? { value: [...new Set(list)] } : { error: "Choose from the options." };
    }
    case "files": {
      const parsed = z.array(FileSchema).max(MAX_FILES_PER_FIELD, `Up to ${MAX_FILES_PER_FIELD} files.`).safeParse(raw);
      if (parsed.success) return { value: parsed.data };
      return { error: parsed.error.issues.some((i) => i.code === "too_big") ? `Up to ${MAX_FILES_PER_FIELD} files.` : "Upload the files again." };
    }
    case "agreement":
      return raw === true ? { value: true } : { error: "Tick the box to continue." };
  }
}

/** Validates a submission against the form the admin built. Throws 422 with per-field errors. */
export function validateSubmission(def: FormDef, values: Record<string, unknown>) {
  const errors: Record<string, string[]> = {};
  const answers: Answer[] = [];
  for (const field of visibleFields(def)) {
    const { value, error } = check(field, values[field.key]);
    if (error) errors[field.key] = [error];
    else if (value !== undefined) answers.push({ key: field.key, label: field.label, type: field.type, value });
  }
  if (Object.keys(errors).length) throw new HttpError(422, "Please check the highlighted fields", errors);
  const byRole = (role: LockedRole) => answers.find((a) => def.sections.some((s) => s.fields.some((f) => f.key === a.key && f.role === role)))?.value;
  return { answers, name: String(byRole("name") ?? ""), phone: String(byRole("phone") ?? "") };
}

/* ---------- Saving the form from the admin ---------- */

const FieldInput = z.object({
  key: z.string().trim().max(60).optional().default(""),
  type: z.enum(FORM_FIELD_TYPES),
  label: z.string().trim().min(1, "Every field needs a label").max(500),
  help: z.string().trim().max(500).default(""),
  placeholder: z.string().trim().max(200).default(""),
  required: z.boolean().default(false),
  hidden: z.boolean().default(false),
  options: z.array(z.string().trim().min(1).max(200)).max(100).default([]),
  width: z.enum(FIELD_WIDTHS).default("full"),
  defaultValue: z.string().trim().max(200).default(""),
  role: z.enum(LOCKED_ROLES).nullable().optional().default(null),
});

export const FormInput = z.object({
  sections: z
    .array(
      z.object({
        id: z.string().trim().max(60).optional().default(""),
        title: z.string().trim().min(1, "Every section needs a heading").max(200),
        intro: z.string().trim().max(1000).default(""),
        hidden: z.boolean().default(false),
        fields: z.array(FieldInput).max(80).default([]),
      }),
    )
    .min(1)
    .max(30),
  submitLabel: z.string().trim().min(1).max(80),
  successTitle: z.string().trim().max(200).default(""),
  successBody: z.string().trim().max(2000).default(""),
  questionsText: z.string().trim().max(300).default(""),
  message: z.string().trim().max(1000).default(""),
});

/**
 * Cleans what the admin sends: keeps existing answer keys, gives new fields a unique key from their
 * label, puts back any locked field that went missing and keeps locked fields visible and required.
 */
export function normaliseForm(input: z.infer<typeof FormInput>, current: FormDef): FormDef {
  const used = new Set<string>();
  const unique = (base: string) => {
    const root = (base || "field").slice(0, 40);
    let key = root;
    for (let i = 2; used.has(key); i++) key = `${root}-${i}`;
    used.add(key);
    return key;
  };
  const currentLocked = new Map(current.sections.flatMap((s) => s.fields.filter((f) => f.role).map((f) => [f.role!, f] as const)));
  const seenRoles = new Set<LockedRole>();

  const sections: Section[] = input.sections.map((s, i) => ({
    id: s.id || `section-${i + 1}-${Date.now().toString(36)}`,
    title: s.title,
    intro: s.intro,
    hidden: s.hidden,
    fields: s.fields.flatMap((f) => {
      // A locked role belongs to one field only; duplicates (e.g. a copied field) become normal fields
      const role = f.role && currentLocked.has(f.role) && !seenRoles.has(f.role) ? f.role : null;
      if (role) seenRoles.add(role);
      const lockedType = role ? currentLocked.get(role)!.type : null;
      const options = CHOICE_TYPES.includes(f.type) ? [...new Set(f.options)] : [];
      if (CHOICE_TYPES.includes(f.type) && !options.length) throw new HttpError(422, `Add at least one option to “${f.label}”`);
      return [
        {
          key: unique(f.key || slugify(f.label).replace(/-([a-z0-9])/g, (_m, c: string) => c.toUpperCase())),
          type: lockedType ?? f.type,
          label: f.label,
          help: f.help,
          placeholder: f.placeholder,
          required: role ? true : f.type === "agreement" ? true : f.required,
          hidden: role ? false : f.hidden,
          options,
          width: f.width,
          defaultValue: f.defaultValue,
          role,
        },
      ];
    }),
  }));

  // Never lose the name, WhatsApp or agreement field: put a missing one back where it was
  for (const [role, field] of currentLocked) {
    if (seenRoles.has(role)) continue;
    const home = sections.find((s) => current.sections.find((c) => c.fields.some((f) => f.role === role))?.id === s.id) ?? sections[role === "agreement" ? sections.length - 1 : 0];
    home.fields.push({ ...field, key: unique(field.key) });
  }

  return { ...input, sections };
}
