"use client";

import { ArrowSquareOutIcon, CaretDownIcon, CopyIcon, EyeSlashIcon, LockSimpleIcon, PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { NoAccess } from "@admin/components/NoAccess";
import { useUnsavedWarning } from "@admin/components/resource/ResourceEditor";
import { DragHandle, Sortable } from "@admin/components/sortable";
import { Button, ButtonLink } from "@admin/components/ui/button";
import { Alert, Badge, Card, Loading } from "@admin/components/ui/feedback";
import { Field, Input, Select, Switch, Textarea } from "@admin/components/ui/form";
import { FormSection, PageHeader } from "@admin/components/ui/layout";
import { useConfirm } from "@admin/components/ui/overlay";
import { ApiError, api } from "@admin/lib/api";
import { useCan } from "@admin/lib/session";
import { cn } from "@admin/lib/utils";

type FieldType = "text" | "textarea" | "number" | "money" | "phone" | "email" | "url" | "select" | "checkboxes" | "choice" | "yesno" | "date" | "time" | "files" | "agreement";
type Width = "full" | "half" | "third" | "quarter";
type FormField = {
  _uid: string;
  key: string;
  type: FieldType;
  label: string;
  help: string;
  placeholder: string;
  required: boolean;
  hidden: boolean;
  options: string[];
  width: Width;
  defaultValue: string;
  role: "name" | "phone" | "agreement" | null;
};
type FormSectionT = { _uid: string; id: string; title: string; intro: string; hidden: boolean; fields: FormField[] };
type FormDef = { sections: FormSectionT[]; submitLabel: string; successTitle: string; successBody: string; questionsText: string; message: string };

const TYPES: { value: FieldType; label: string; hint: string }[] = [
  { value: "text", label: "Short text", hint: "One line, e.g. a name" },
  { value: "textarea", label: "Long text", hint: "A few lines, e.g. an address" },
  { value: "number", label: "Number", hint: "Bedrooms, guests…" },
  { value: "money", label: "₹ Amount", hint: "Rates, deposits" },
  { value: "phone", label: "Phone number", hint: "" },
  { value: "email", label: "Email", hint: "" },
  { value: "url", label: "Link", hint: "Google Maps, Instagram…" },
  { value: "select", label: "Dropdown", hint: "Pick one from a list" },
  { value: "choice", label: "Choice buttons", hint: "Pick one, shown as pills" },
  { value: "checkboxes", label: "Checkboxes", hint: "Pick any number" },
  { value: "yesno", label: "Yes / No", hint: "" },
  { value: "date", label: "Date", hint: "" },
  { value: "time", label: "Time", hint: "" },
  { value: "files", label: "Photo & video upload", hint: "Up to 20 files, 50 MB each" },
  { value: "agreement", label: "Agreement checkbox", hint: "Must be ticked to submit" },
];
const typeLabel = (t: FieldType) => TYPES.find((x) => x.value === t)?.label ?? t;
const WIDTHS: { value: Width; label: string }[] = [
  { value: "full", label: "Full row" },
  { value: "half", label: "Half (2 per row)" },
  { value: "third", label: "Third (3 per row)" },
  { value: "quarter", label: "Quarter (4 per row; 2 on phones)" },
];
const HAS_OPTIONS: FieldType[] = ["select", "choice", "checkboxes"];
const HAS_PLACEHOLDER: FieldType[] = ["text", "textarea", "number", "money", "phone", "email", "url", "select", "files"];
const ROLE_NOTE = { name: "Owner's name in Owner leads", phone: "Used for the WhatsApp and Call buttons in Owner leads", agreement: "Owners must tick it to submit" };

const uid = () => Math.random().toString(36).slice(2, 10);
const withUids = (d: Omit<FormDef, "sections"> & { sections: Omit<FormSectionT, "_uid">[] }): FormDef => ({
  ...d,
  sections: d.sections.map((s) => ({ ...s, _uid: uid(), fields: (s.fields as Omit<FormField, "_uid">[]).map((f) => ({ ...f, _uid: uid() })) })),
});
/** Compare drafts without the client-only ids */
const snapshot = (d: FormDef | null) => JSON.stringify(d, (k, v) => (k === "_uid" ? undefined : v));

function newField(type: FieldType): FormField {
  const label = type === "agreement" ? "I agree to the {terms}." : typeLabel(type);
  return {
    _uid: uid(),
    key: "",
    type,
    label,
    help: "",
    placeholder: "",
    required: type === "agreement",
    hidden: false,
    options: HAS_OPTIONS.includes(type) ? ["Option 1", "Option 2"] : [],
    width: ["number", "money", "date", "time"].includes(type) ? "quarter" : "full",
    defaultValue: "",
    role: null,
  };
}

/** One option per line; the text keeps blank lines while typing */
function OptionsEditor({ options, onChange }: { options: string[]; onChange: (o: string[]) => void }) {
  const [text, setText] = useState(options.join("\n"));
  return (
    <Field label="Options" help="One per line. Order here is the order owners see." className="sm:col-span-2">
      <Textarea
        rows={Math.min(10, Math.max(3, options.length + 1))}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          onChange([...new Set(e.target.value.split("\n").map((l) => l.trim()).filter(Boolean))]);
        }}
      />
    </Field>
  );
}

function FieldEditor({ field, sections, sectionUid, onChange, onMove }: { field: FormField; sections: FormSectionT[]; sectionUid: string; onChange: (f: FormField) => void; onMove: (toSection: string) => void }) {
  const set = <K extends keyof FormField>(k: K, v: FormField[K]) => onChange({ ...field, [k]: v });
  const locked = Boolean(field.role);
  return (
    <div className="grid gap-4 border-t border-line bg-sand/30 p-4 sm:grid-cols-2">
      <Field label={field.type === "agreement" ? "Agreement text" : "Question"} help={field.type === "agreement" ? "{terms} becomes a link to the Partner Terms page" : undefined} className="sm:col-span-2">
        {field.type === "agreement" ? <Textarea rows={2} value={field.label} onChange={(e) => set("label", e.target.value)} /> : <Input value={field.label} onChange={(e) => set("label", e.target.value)} />}
      </Field>
      <Field label="Answer type" help={locked ? "This field's type is fixed." : undefined}>
        <Select
          value={field.type}
          disabled={locked}
          onChange={(e) => {
            const type = e.target.value as FieldType;
            onChange({ ...field, type, options: HAS_OPTIONS.includes(type) ? (field.options.length ? field.options : ["Option 1", "Option 2"]) : [], required: type === "agreement" ? true : field.required });
          }}
        >
          {TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
              {t.hint ? ` — ${t.hint}` : ""}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Width on the form">
        <Select value={field.width} onChange={(e) => set("width", e.target.value as Width)}>
          {WIDTHS.map((w) => (
            <option key={w.value} value={w.value}>
              {w.label}
            </option>
          ))}
        </Select>
      </Field>
      {HAS_OPTIONS.includes(field.type) && <OptionsEditor key={field._uid} options={field.options} onChange={(o) => set("options", o)} />}
      {HAS_PLACEHOLDER.includes(field.type) && (
        <Field label={field.type === "files" ? "Upload box text" : field.type === "select" ? "Empty choice text" : "Placeholder"} help={field.type === "select" ? "Shown before a choice is made, e.g. Select" : "Grey example text inside the box"}>
          <Input value={field.placeholder} onChange={(e) => set("placeholder", e.target.value)} />
        </Field>
      )}
      {field.type !== "agreement" && (
        <Field label="Help text" help="Small line under the question">
          <Input value={field.help} onChange={(e) => set("help", e.target.value)} />
        </Field>
      )}
      {["select", "choice", "checkboxes", "yesno"].includes(field.type) && (
        <Field label="Pre-selected">
          <Select value={field.defaultValue} onChange={(e) => set("defaultValue", e.target.value)}>
            <option value="">Nothing</option>
            {(field.type === "yesno" ? ["Yes", "No"] : field.options).map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </Select>
        </Field>
      )}
      {["text", "number", "money", "date", "time"].includes(field.type) && (
        <Field label="Pre-filled value" help={field.type === "time" ? "e.g. 13:00" : "Leave empty for none"}>
          <Input value={field.defaultValue} onChange={(e) => set("defaultValue", e.target.value)} />
        </Field>
      )}
      <Field label="Section">
        <Select value={sectionUid} onChange={(e) => onMove(e.target.value)}>
          {sections.map((s, i) => (
            <option key={s._uid} value={s._uid}>
              {i + 1}. {s.title || "Untitled section"}
            </option>
          ))}
        </Select>
      </Field>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 sm:col-span-2">
        <Switch id={`req-${field._uid}`} checked={field.required || locked || field.type === "agreement"} disabled={locked || field.type === "agreement"} onChange={(v) => set("required", v)} label="Required" />
        <Switch id={`show-${field._uid}`} checked={!field.hidden} disabled={locked} onChange={(v) => set("hidden", !v)} label="Show on the form" />
        {locked && (
          <span className="inline-flex items-center gap-1.5 text-[0.8125rem] text-ink-soft">
            <LockSimpleIcon className="size-3.5" /> Locked: {ROLE_NOTE[field.role!]}. You can rename or move it.
          </span>
        )}
        {field.key && <span className="text-[0.75rem] text-ink-muted">Answer id: {field.key}</span>}
      </div>
    </div>
  );
}

export default function OwnerFormBuilderPage() {
  const can = useCan();
  const qc = useQueryClient();
  const confirm = useConfirm();
  const query = useQuery({ queryKey: ["owner-form"], queryFn: () => api<FormDef>("/admin/forms/owner"), enabled: can("content") });
  const [draft, setDraft] = useState<FormDef | null>(null);
  const [saved, setSaved] = useState("");
  const [loadedAt, setLoadedAt] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (query.data && query.dataUpdatedAt !== loadedAt) {
    const d = withUids(query.data);
    setLoadedAt(query.dataUpdatedAt);
    setDraft(d);
    setSaved(snapshot(d));
  }
  const dirty = draft !== null && snapshot(draft) !== saved;
  useUnsavedWarning(dirty);

  if (!can("content")) return <NoAccess />;
  if (!draft) return query.error ? <Alert tone="error">{query.error.message}</Alert> : <Loading />;

  const setSections = (sections: FormSectionT[]) => setDraft({ ...draft, sections });
  const patchSection = (sid: string, p: Partial<FormSectionT>) => setSections(draft.sections.map((s) => (s._uid === sid ? { ...s, ...p } : s)));
  const patchField = (sid: string, f: FormField) => patchSection(sid, { fields: draft.sections.find((s) => s._uid === sid)!.fields.map((x) => (x._uid === f._uid ? f : x)) });
  const moveField = (from: string, to: string, f: FormField) =>
    setSections(draft.sections.map((s) => (s._uid === from ? { ...s, fields: s.fields.filter((x) => x._uid !== f._uid) } : s._uid === to ? { ...s, fields: [...s.fields, f] } : s)));
  const addField = (sid: string, type: FieldType) => {
    const f = newField(type);
    patchSection(sid, { fields: [...draft.sections.find((s) => s._uid === sid)!.fields, f] });
    setOpen(f._uid);
  };
  const duplicateField = (sid: string, f: FormField) => {
    const s = draft.sections.find((x) => x._uid === sid)!;
    const copy = { ...f, _uid: uid(), key: "", role: null, label: `${f.label} (copy)` };
    const i = s.fields.findIndex((x) => x._uid === f._uid);
    patchSection(sid, { fields: [...s.fields.slice(0, i + 1), copy, ...s.fields.slice(i + 1)] });
    setOpen(copy._uid);
  };
  const deleteField = async (sid: string, f: FormField) => {
    if (await confirm({ title: `Delete “${f.label.replace("{terms}", "terms")}”?`, body: "Owners won't see this question any more. Answers already received keep it.", confirmLabel: "Delete field", danger: true }))
      patchSection(sid, { fields: draft.sections.find((s) => s._uid === sid)!.fields.filter((x) => x._uid !== f._uid) });
  };
  const deleteSection = async (s: FormSectionT) => {
    if (s.fields.some((f) => f.role)) {
      toast.error("Move the locked fields (name, WhatsApp, agreement) to another section first.");
      return;
    }
    if (await confirm({ title: `Delete “${s.title}”?`, body: s.fields.length ? `Its ${s.fields.length} field${s.fields.length === 1 ? "" : "s"} are deleted too. Answers already received keep them.` : undefined, confirmLabel: "Delete section", danger: true }))
      setSections(draft.sections.filter((x) => x._uid !== s._uid));
  };
  const addSection = () => {
    const s: FormSectionT = { _uid: uid(), id: "", title: "New section", intro: "", hidden: false, fields: [] };
    setSections([...draft.sections, s]);
  };

  const save = async () => {
    setSaving(true);
    try {
      const next = await api<FormDef>("/admin/forms/owner", { method: "PUT", json: JSON.parse(snapshot(draft)) });
      qc.setQueryData(["owner-form"], next);
      toast.success("Form saved. The website updates in a few seconds.");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Couldn't save the form");
    } finally {
      setSaving(false);
    }
  };
  const reset = async () => {
    if (!(await confirm({ title: "Reset to the original form?", body: "Puts back the sections, fields and options from the client's PDF form. Answers already received are not affected.", confirmLabel: "Reset form", danger: true })))
      return;
    try {
      const next = await api<FormDef>("/admin/forms/owner/reset", { method: "POST" });
      qc.setQueryData(["owner-form"], next);
      toast.success("Form reset to the original.");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Couldn't reset the form");
    }
  };

  const set = <K extends keyof FormDef>(k: K, v: FormDef[K]) => setDraft({ ...draft, [k]: v });
  const fieldCount = draft.sections.reduce((n, s) => n + s.fields.length, 0);

  return (
    <>
      <PageHeader
        title="Owner form"
        description="The listing form owners fill in on Partner with us. Add, remove and reorder sections and fields; submissions arrive in Owner leads. The heading above the form is edited in Pages → Partner with us."
        actions={
          <>
            <ButtonLink href="/owners#partner-form" target="_blank" variant="secondary" icon={<ArrowSquareOutIcon className="size-4" />}>
              View form
            </ButtonLink>
            <Button onClick={save} loading={saving} disabled={!dirty}>
              {dirty ? "Save form" : "Saved"}
            </Button>
          </>
        }
      />

      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-[0.875rem] text-ink-soft">
          {draft.sections.length} sections · {fieldCount} fields. Drag <span className="font-semibold">⋮⋮</span> to reorder.
        </p>
        <Button variant="ghost" size="sm" onClick={reset}>
          Reset to original
        </Button>
      </div>

      <Sortable
        items={draft.sections}
        getId={(s) => s._uid}
        onReorder={setSections}
        className="space-y-4"
        render={(s, si, handle) => (
          <Card padded={false} className={cn(s.hidden && "opacity-75")}>
            <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-3 sm:px-4">
              <DragHandle handle={handle} label="Drag to reorder section" />
              <span className="font-display text-[1.25rem] text-gold-deep tabular-nums">{si + 1}.</span>
              <Input value={s.title} onChange={(e) => patchSection(s._uid, { title: e.target.value })} aria-label="Section heading" className="min-w-0 flex-1 basis-40 font-semibold" />
              <div className="flex items-center gap-2">
                <Switch id={`sec-${s._uid}`} checked={!s.hidden} onChange={(v) => patchSection(s._uid, { hidden: !v })} label="Show" />
                <Button variant="ghost" size="icon" onClick={() => deleteSection(s)} aria-label={`Delete section ${s.title}`}>
                  <TrashIcon className="size-4" />
                </Button>
              </div>
            </div>
            <div className="space-y-3 p-3 sm:p-4">
              <Input value={s.intro} onChange={(e) => patchSection(s._uid, { intro: e.target.value })} placeholder="Optional line under the heading, e.g. Tick everything guests can use." aria-label="Section intro" />
              {s.hidden && s.fields.some((f) => f.role) && <Alert tone="info">This section is hidden, but its locked fields still show so owners can be contacted.</Alert>}
              <Sortable
                items={s.fields}
                getId={(f) => f._uid}
                onReorder={(fields) => patchSection(s._uid, { fields })}
                className="space-y-2"
                render={(f, _fi, fh) => {
                  const expanded = open === f._uid;
                  return (
                    <div className={cn("overflow-hidden rounded-[10px] border bg-white", expanded ? "border-gold/60" : "border-line")}>
                      <div className="flex items-center gap-1.5 py-1.5 pr-1.5 pl-1.5 sm:gap-2">
                        <DragHandle handle={fh} label="Drag to reorder field" />
                        <button type="button" onClick={() => setOpen(expanded ? null : f._uid)} className="flex min-w-0 flex-1 flex-col items-start py-1 text-left sm:flex-row sm:items-center sm:gap-3" aria-expanded={expanded}>
                          <span className={cn("min-w-0 truncate text-[0.9375rem] font-medium", f.hidden && "text-ink-muted line-through")}>{f.label.replace("{terms}", "Partner Terms")}</span>
                          <span className="flex shrink-0 flex-wrap items-center gap-1.5">
                            <Badge>{typeLabel(f.type)}</Badge>
                            {(f.required || f.role || f.type === "agreement") && <Badge tone="gold">Required</Badge>}
                            {f.role && (
                              <Badge tone="info">
                                <LockSimpleIcon className="size-3" /> Locked
                              </Badge>
                            )}
                            {f.hidden && (
                              <Badge tone="warn">
                                <EyeSlashIcon className="size-3" /> Hidden
                              </Badge>
                            )}
                          </span>
                        </button>
                        <Button variant="ghost" size="icon" onClick={() => duplicateField(s._uid, f)} aria-label={`Duplicate ${f.label}`} className="hidden sm:inline-flex">
                          <CopyIcon className="size-4" />
                        </Button>
                        {!f.role && (
                          <Button variant="ghost" size="icon" onClick={() => deleteField(s._uid, f)} aria-label={`Delete ${f.label}`}>
                            <TrashIcon className="size-4" />
                          </Button>
                        )}
                        <Button variant="ghost" size="icon" onClick={() => setOpen(expanded ? null : f._uid)} aria-label={expanded ? "Close" : "Edit"}>
                          <CaretDownIcon className={cn("size-4 transition-transform", expanded && "rotate-180")} />
                        </Button>
                      </div>
                      {expanded && <FieldEditor field={f} sections={draft.sections} sectionUid={s._uid} onChange={(nf) => patchField(s._uid, nf)} onMove={(to) => to !== s._uid && moveField(s._uid, to, f)} />}
                    </div>
                  );
                }}
              />
              {!s.fields.length && <p className="rounded-[10px] border border-dashed border-line px-4 py-5 text-center text-[0.875rem] text-ink-soft">No fields yet. Add one below.</p>}
              <div className="flex items-center gap-2">
                <PlusIcon className="size-4 shrink-0 text-gold" />
                <Select
                  value=""
                  aria-label={`Add a field to ${s.title}`}
                  onChange={(e) => e.target.value && addField(s._uid, e.target.value as FieldType)}
                  className="w-full sm:w-72"
                >
                  <option value="">Add a field…</option>
                  {TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                      {t.hint ? ` — ${t.hint}` : ""}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
          </Card>
        )}
      />
      <Button variant="secondary" icon={<PlusIcon className="size-4" />} onClick={addSection} className="mt-4">
        Add section
      </Button>

      <Card className="mt-6">
        <FormSection title="Submit & thank-you" description="The button at the end, and what owners see after sending.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Submit button">
              <Input value={draft.submitLabel} onChange={(e) => set("submitLabel", e.target.value)} />
            </Field>
            <Field label="Thank-you heading">
              <Input value={draft.successTitle} onChange={(e) => set("successTitle", e.target.value)} />
            </Field>
            <Field label="Thank-you text" className="sm:col-span-2">
              <Textarea rows={2} value={draft.successBody} onChange={(e) => set("successBody", e.target.value)} />
            </Field>
            <Field label="Line under the button" help="{number} becomes the WhatsApp number from Site settings. Leave empty to hide.">
              <Input value={draft.questionsText} onChange={(e) => set("questionsText", e.target.value)} />
            </Field>
            <Field label="WhatsApp message for that line">
              <Input value={draft.message} onChange={(e) => set("message", e.target.value)} />
            </Field>
          </div>
        </FormSection>
      </Card>

      {dirty && (
        <div className="sticky bottom-4 z-20 mt-6 flex items-center justify-between gap-3 rounded-full border border-line bg-white/95 py-2 pr-2 pl-5 shadow-xl backdrop-blur">
          <span className="text-[0.875rem] font-medium">Unsaved changes</span>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" onClick={() => setDraft(withUids(JSON.parse(saved)))}>
              Discard
            </Button>
            <Button size="sm" onClick={save} loading={saving}>
              Save form
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
