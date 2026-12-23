import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { env } from "../config/env.js";
import { slugify } from "./http.js";

/** Longest edge kept for uploads; enough for a full-bleed hero on a 4K screen once Next.js resizes it. */
const MAX_EDGE = 2560;

export type StoredImage = { src: string; filename: string; width: number; height: number; size: number; mime: string; blur: string };

/** A tiny blurred preview, inlined as a data URL and shown while the real photo loads. */
export async function blurDataUrl(input: Buffer | string) {
  const buf = await sharp(input).resize(16, 16, { fit: "inside" }).webp({ quality: 40 }).toBuffer();
  return `data:image/webp;base64,${buf.toString("base64")}`;
}

/**
 * Saves an uploaded image as WebP under UPLOADS_DIR/<folder>/<yyyy>/<mm>/ and returns its public path.
 * Rotates by EXIF, strips metadata and caps the size.
 */
export async function saveImage(input: Buffer, opts: { folder: string; originalName: string }): Promise<StoredImage> {
  const folder = slugify(opts.folder) || "general";
  const now = new Date();
  const dir = path.join(folder, String(now.getUTCFullYear()), String(now.getUTCMonth() + 1).padStart(2, "0"));
  const base = slugify(path.parse(opts.originalName).name).slice(0, 50) || "image";
  const filename = `${base}-${randomBytes(4).toString("hex")}.webp`;

  const pipeline = sharp(input, { failOn: "error" }).rotate().resize(MAX_EDGE, MAX_EDGE, { fit: "inside", withoutEnlargement: true });
  const { data, info } = await pipeline.webp({ quality: 82 }).toBuffer({ resolveWithObject: true });

  await fs.mkdir(path.join(env.uploadsDir, dir), { recursive: true });
  await fs.writeFile(path.join(env.uploadsDir, dir, filename), data);

  return {
    src: `/uploads/${[...dir.split(path.sep), filename].join("/")}`,
    filename: opts.originalName,
    width: info.width,
    height: info.height,
    size: data.length,
    mime: "image/webp",
    blur: await blurDataUrl(data),
  };
}

export type StoredFile = { src: string; name: string; kind: "image" | "video" | "file"; size: number };

/**
 * Keeps a file sent with the owner onboarding form. Photos are resized to WebP like admin uploads;
 * videos, and photos we can't decode (e.g. some iPhone HEIC files), are kept as they arrived.
 * `tmpPath` is a file multer wrote to disk; it is moved or removed here.
 */
export async function saveOwnerFile(tmpPath: string, opts: { originalName: string; mime: string }): Promise<StoredFile> {
  const now = new Date();
  const dir = path.join("owner-leads", String(now.getUTCFullYear()), String(now.getUTCMonth() + 1).padStart(2, "0"));
  const parsed = path.parse(opts.originalName);
  const base = slugify(parsed.name).slice(0, 50) || "file";
  const isVideo = opts.mime.startsWith("video/");

  if (!isVideo) {
    try {
      const img = await saveImage(await fs.readFile(tmpPath), { folder: "owner-leads", originalName: opts.originalName });
      await fs.rm(tmpPath, { force: true });
      return { src: img.src, name: opts.originalName, kind: "image", size: img.size };
    } catch {
      // fall through and keep the original
    }
  }

  const ext = (parsed.ext.toLowerCase().replace(/[^.a-z0-9]/g, "") || (isVideo ? ".mp4" : "")).slice(0, 6);
  const filename = `${base}-${randomBytes(4).toString("hex")}${ext}`;
  await fs.mkdir(path.join(env.uploadsDir, dir), { recursive: true });
  const dest = path.join(env.uploadsDir, dir, filename);
  await fs.rename(tmpPath, dest).catch(async () => {
    await fs.copyFile(tmpPath, dest);
    await fs.rm(tmpPath, { force: true });
  });
  const { size } = await fs.stat(dest);
  // An original JPG/PNG/WebP still shows as a picture; anything else (e.g. HEIC) is a download
  const viewable = /\.(jpe?g|png|webp|gif|avif)$/.test(ext);
  return { src: `/uploads/${[...dir.split(path.sep), filename].join("/")}`, name: opts.originalName, kind: isVideo ? "video" : viewable ? "image" : "file", size };
}

/**
 * Moves an uploaded villa video from multer's temp folder to UPLOADS_DIR/<folder>/<yyyy>/<mm>/.
 * MP4 and MOV share the same container, so both are saved as .mp4: browsers refuse files served as video/quicktime.
 */
export async function saveVideo(tmpPath: string, opts: { folder: string; originalName: string }) {
  const now = new Date();
  const dir = path.join(slugify(opts.folder) || "general", String(now.getUTCFullYear()), String(now.getUTCMonth() + 1).padStart(2, "0"));
  const base = slugify(path.parse(opts.originalName).name).slice(0, 50) || "video";
  const filename = `${base}-${randomBytes(4).toString("hex")}.mp4`;
  const dest = path.join(env.uploadsDir, dir, filename);
  await fs.mkdir(path.dirname(dest), { recursive: true });
  await fs.rename(tmpPath, dest).catch(async () => {
    await fs.copyFile(tmpPath, dest);
    await fs.rm(tmpPath, { force: true });
  });
  const { size } = await fs.stat(dest);
  return { src: `/uploads/${[...dir.split(path.sep), filename].join("/")}`, filename: opts.originalName, size, mime: "video/mp4" };
}

/** Deletes an uploaded file. Seed photos (served from seed-assets) are never touched. */
export async function deleteUpload(src: string) {
  if (!src.startsWith("/uploads/")) return;
  const file = path.resolve(env.uploadsDir, src.slice("/uploads/".length));
  if (!file.startsWith(env.uploadsDir + path.sep)) return;
  await fs.rm(file, { force: true });
}
