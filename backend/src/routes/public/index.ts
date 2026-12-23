import path from "node:path";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import multer from "multer";
import { z } from "zod";
import { env } from "../../config/env.js";
import { HttpError, parse } from "../../lib/http.js";
import { validateSubmission } from "../../lib/forms.js";
import { getOwnerForm } from "../../lib/owner-form.js";
import { saveOwnerFile } from "../../lib/storage.js";
import { VillaNight } from "../../models/calendar.js";
import { Villa } from "../../models/catalog.js";
import { Enquiry, OwnerLead } from "../../models/leads.js";
import { addDays, dayKey, todayIST } from "../../services/dates.js";
import { buildContentBundle } from "./content.js";

export const publicRouter = Router();

const formLimiter = rateLimit({ windowMs: 10 * 60 * 1000, limit: 30, standardHeaders: "draft-8", legacyHeaders: false, message: { error: "Too many requests. Please try again shortly." } });

const str = (max: number) => z.string().trim().max(max).optional();

const Attribution = z
  .object({
    source: str(80),
    medium: str(80),
    campaign: str(160),
    content: str(160),
    term: str(160),
    referrer: str(300),
    landing: str(300),
    label: str(200),
  })
  .partial()
  .default({});

/** All published content, cached by the website. */
publicRouter.get("/content", async (_req, res) => {
  res.setHeader("Cache-Control", "public, max-age=0, s-maxage=60");
  res.json(await buildContentBundle());
});

/**
 * Blocked nights per villa slug, from today for about a year. Browsers ask for this directly, so it is
 * never as old as a cached page. Only dates leave the server, not the reason or note.
 */
publicRouter.get("/availability", async (_req, res) => {
  const villas = await Villa.find({ status: { $in: ["live", "coming-soon"] } }).select("slug").lean();
  const today = todayIST();
  const nights = await VillaNight.find({ villa: { $in: villas.map((v) => v._id) }, date: { $gte: today, $lt: addDays(today, 400) } })
    .sort("date")
    .select("villa date")
    .lean();
  const slugs = new Map(villas.map((v) => [String(v._id), v.slug]));
  const unavailable: Record<string, string[]> = {};
  for (const n of nights) (unavailable[slugs.get(String(n.villa))!] ??= []).push(dayKey(n.date));
  res.setHeader("Cache-Control", "no-store");
  res.json({ unavailable });
});

/** A name and a phone number are compulsory, so every lead can be called back. */
const Phone = z
  .string({ error: "Enter your mobile number" })
  .trim()
  .max(30)
  .refine((v) => /^\d{10,15}$/.test(v.replace(/\D/g, "")), "Enter a valid mobile number");

/** The enquiry form saves here in the background before WhatsApp opens. */
publicRouter.post("/enquiries", formLimiter, async (req, res) => {
  const body = parse(
    z.object({
      villa: str(120),
      destination: str(120),
      checkIn: z.iso.date().optional(),
      checkOut: z.iso.date().optional(),
      guests: z.coerce.number().int().min(0).max(500).optional(),
      occasion: str(120),
      name: z.string({ error: "Enter your name" }).trim().min(2, "Enter your name").max(120),
      phone: Phone,
      note: str(2000),
      placement: str(120),
      page: str(500),
      attribution: Attribution,
    }),
    req.body,
  );
  const villa = body.villa ? await Villa.findOne({ slug: body.villa }).select("name").lean() : null;
  const doc = await Enquiry.create({
    ...body,
    villa: villa?._id,
    villaName: villa?.name,
    checkIn: body.checkIn ? new Date(body.checkIn) : undefined,
    checkOut: body.checkOut ? new Date(body.checkOut) : undefined,
  });
  res.status(201).json({ ok: true, id: doc._id });
});

/** Photos and videos for the owner onboarding form go to disk first, then into UPLOADS_DIR/owner-leads. */
const OWNER_FILE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "video/mp4", "video/quicktime"];
export const OWNER_FILE_MAX_MB = 50;

const ownerUpload = multer({
  dest: path.join(env.uploadsDir, ".tmp"),
  limits: { fileSize: OWNER_FILE_MAX_MB * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) =>
    OWNER_FILE_TYPES.includes(file.mimetype) ? cb(null, true) : cb(new HttpError(415, `${file.originalname} isn't a photo or video we can take (JPG, PNG or MP4)`)),
});

// 20 files a form, with room for retries
const uploadLimiter = rateLimit({ windowMs: 10 * 60 * 1000, limit: 60, standardHeaders: "draft-8", legacyHeaders: false, message: { error: "Too many uploads. Please try again shortly." } });

/** One file per request, so owners on mobile data see each file finish and only retry the one that failed. */
publicRouter.post("/owner-leads/files", uploadLimiter, ownerUpload.single("file"), async (req, res) => {
  if (!req.file) throw new HttpError(400, "Choose a photo or video");
  const saved = await saveOwnerFile(req.file.path, { originalName: req.file.originalname, mime: req.file.mimetype });
  res.status(201).json(saved);
});

/** Owner listing form on /owners: no sign-in. Answers are checked against the form built in the admin. */
publicRouter.post("/owner-leads", formLimiter, async (req, res) => {
  const meta = parse(z.object({ answers: z.record(z.string(), z.unknown()).default({}), source: str(80), page: str(300), attribution: Attribution }), req.body);
  const { answers, name, phone } = validateSubmission(await getOwnerForm(), meta.answers);
  const doc = await OwnerLead.create({ name, phone, answers, agreedAt: new Date(), source: meta.source, page: meta.page, attribution: meta.attribution });
  res.status(201).json({ ok: true, id: doc._id });
});
