import { Destination } from "../models/catalog.js";
import { FormDefinition, OWNER_FORM_KEY } from "../models/forms.js";
import { defaultOwnerForm } from "../seed/data/owner-form.js";
import type { FormDef } from "./forms.js";

/** The owner listing form; created from the client's PDF layout the first time it is needed. */
export async function getOwnerForm(): Promise<FormDef> {
  const existing = await FormDefinition.findOne({ key: OWNER_FORM_KEY }).lean();
  if (existing) return existing as unknown as FormDef;
  const areas = (await Destination.find({ status: "published" }).sort("order").select("name").lean()).map((d) => d.name);
  const created = await FormDefinition.findOneAndUpdate(
    { key: OWNER_FORM_KEY },
    { $setOnInsert: { key: OWNER_FORM_KEY, ...defaultOwnerForm(areas.length ? areas : undefined) } },
    { upsert: true, new: true, lean: true },
  );
  console.info("[content] created the owner listing form");
  return created as unknown as FormDef;
}
