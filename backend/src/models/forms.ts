import { Schema, model, type InferSchemaType } from "mongoose";

/**
 * Forms the team builds in the admin (Owner form). The website renders whatever is stored here,
 * and the API validates submissions against it.
 */

export const FORM_FIELD_TYPES = [
  "text",
  "textarea",
  "number",
  "money",
  "phone",
  "email",
  "url",
  "select",
  "checkboxes",
  "choice",
  "yesno",
  "date",
  "time",
  "files",
  "agreement",
] as const;
export type FormFieldType = (typeof FORM_FIELD_TYPES)[number];

/** Fields the inbox relies on: they can be renamed and moved, never deleted, hidden or made optional */
export const LOCKED_ROLES = ["name", "phone", "agreement"] as const;
export type LockedRole = (typeof LOCKED_ROLES)[number];

export const FIELD_WIDTHS = ["full", "half", "third", "quarter"] as const;

const FormFieldSchema = new Schema(
  {
    /** Stable answer key, e.g. "propertyName". Set when the field is created and never changed. */
    key: { type: String, required: true },
    type: { type: String, enum: FORM_FIELD_TYPES, required: true },
    label: { type: String, required: true },
    help: { type: String, default: "" },
    placeholder: { type: String, default: "" },
    required: { type: Boolean, default: false },
    hidden: { type: Boolean, default: false },
    /** Choices for select, checkboxes and choice fields */
    options: { type: [String], default: [] },
    width: { type: String, enum: FIELD_WIDTHS, default: "full" },
    /** Pre-filled value (a choice, a time like 13:00…) */
    defaultValue: { type: String, default: "" },
    role: { type: String, enum: [...LOCKED_ROLES, null], default: null },
  },
  { _id: false },
);

const FormSectionSchema = new Schema(
  {
    id: { type: String, required: true },
    title: { type: String, required: true },
    intro: { type: String, default: "" },
    hidden: { type: Boolean, default: false },
    fields: { type: [FormFieldSchema], default: [] },
  },
  { _id: false },
);

const FormDefinitionSchema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    sections: { type: [FormSectionSchema], default: [] },
    submitLabel: { type: String, default: "Submit" },
    successTitle: { type: String, default: "Thank you" },
    successBody: { type: String, default: "" },
    /** "{number}" becomes the WhatsApp number from Settings */
    questionsText: { type: String, default: "" },
    /** Pre-filled WhatsApp message for the questions link */
    message: { type: String, default: "" },
  },
  { timestamps: true, minimize: false },
);

export const FormDefinition = model("FormDefinition", FormDefinitionSchema);
export type FormDefinitionDoc = InferSchemaType<typeof FormDefinitionSchema>;
export type FormField = InferSchemaType<typeof FormFieldSchema>;

export const OWNER_FORM_KEY = "owner-listing";
