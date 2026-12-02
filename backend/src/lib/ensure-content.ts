import { Page, Policy } from "../models/content.js";
import { getPolicy } from "../seed/data/policies.js";
import { defaultPages } from "../seed/pages.js";
import { getOwnerForm } from "./owner-form.js";

/**
 * Content added after launch that the website links to. The seed only fills an empty database,
 * so on start-up we add anything missing. Admin edits are never overwritten, except the one-time
 * upgrade of the old short owner form below.
 */
export async function ensureContent() {
  const partnerTerms = getPolicy("partner-terms");
  if (partnerTerms && !(await Policy.exists({ slug: partnerTerms.slug }))) {
    await Policy.create({
      slug: partnerTerms.slug,
      title: partnerTerms.title,
      summary: partnerTerms.summary,
      sections: partnerTerms.sections,
      order: await Policy.countDocuments(),
    });
    console.info("[content] created the Partner terms policy");
  }

  await upgradeOwnerForm();
  await getOwnerForm();
}

/**
 * The /owners form became the full listing form (Dec 2026); its page section now holds only the
 * heading text above the form. A section without `eyebrow` still has the old short-form copy.
 */
async function upgradeOwnerForm() {
  const page = await Page.findOne({ key: "owners" });
  const section = page?.sections.find((s) => s.key === "form");
  const data = (section?.data ?? {}) as Record<string, unknown>;
  if (!page || !section || "eyebrow" in data) return;
  const fresh = defaultPages(() => null).owners.sections.form.data;
  section.data = { ...data, ...fresh };
  page.markModified("sections");
  await page.save();
  console.info("[content] upgraded the owner form text on /owners");
}
