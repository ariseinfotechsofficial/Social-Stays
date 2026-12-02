import { Router } from "express";
import { logActivity } from "../../lib/activity.js";
import { requirePermission } from "../../lib/auth.js";
import { FormInput, normaliseForm } from "../../lib/forms.js";
import { parse } from "../../lib/http.js";
import { getOwnerForm } from "../../lib/owner-form.js";
import { revalidateSite } from "../../lib/revalidate.js";
import { FormDefinition, OWNER_FORM_KEY } from "../../models/forms.js";
import { defaultOwnerForm } from "../../seed/data/owner-form.js";
import { Destination } from "../../models/catalog.js";

/** The admin's Owner form builder. */
export const formsRouter = Router();
formsRouter.use(requirePermission("content"));

formsRouter.get("/owner", async (_req, res) => {
  res.json(await getOwnerForm());
});

formsRouter.put("/owner", async (req, res) => {
  const next = normaliseForm(parse(FormInput, req.body), await getOwnerForm());
  const doc = await FormDefinition.findOneAndUpdate({ key: OWNER_FORM_KEY }, { $set: next }, { new: true, runValidators: true, lean: true });
  logActivity(req, "update", "owner form", { label: "Owner listing form", meta: { sections: next.sections.length, fields: next.sections.reduce((n, s) => n + s.fields.length, 0) } });
  revalidateSite();
  res.json(doc);
});

/** Back to the client's original PDF layout (answers already received are untouched). */
formsRouter.post("/owner/reset", async (req, res) => {
  const areas = (await Destination.find({ status: "published" }).sort("order").select("name").lean()).map((d) => d.name);
  const doc = await FormDefinition.findOneAndUpdate({ key: OWNER_FORM_KEY }, { $set: defaultOwnerForm(areas.length ? areas : undefined) }, { new: true, upsert: true, lean: true });
  logActivity(req, "reset", "owner form", { label: "Owner listing form" });
  revalidateSite();
  res.json(doc);
});
