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
import { Villa } from "../../models/catalog.js";
import { Enquiry, OwnerLead } from "../../models/leads.js";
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
      name: str(120),
      phone: str(30),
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
