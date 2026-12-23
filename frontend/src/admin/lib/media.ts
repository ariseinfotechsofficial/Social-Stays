import { API_BASE, ApiError } from "@admin/lib/api";

/** An image as stored on a document (snapshot of a media item plus alt text for this use) */
export type ImageValue = { src: string; width?: number; height?: number; alt?: string; blur?: string; media?: string };

/** An uploaded video as stored on a villa; the poster is a still frame */
export type VideoValue = { src: string; title?: string; poster?: ImageValue | null; media?: string };

export type MediaItem = {
  _id: string;
  /** Missing on older photos */
  kind?: "image" | "video";
  filename: string;
  src: string;
  folder: string;
  width?: number;
  height?: number;
  size?: number;
  alt: string;
  blur?: string;
  source: "upload" | "seed";
  createdAt: string;
};

export const toImage = (m: MediaItem, alt?: string): ImageValue => ({ src: m.src, width: m.width, height: m.height, alt: alt ?? m.alt, blur: m.blur, media: m._id });

const MAX_EDGE = 2560;

/**
 * Shrinks big camera photos in the browser before upload: faster on phones and keeps every request
 * well under hosting limits. The server converts to WebP anyway.
 */
async function prepare(file: File): Promise<Blob | File> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size < 4 * 1024 * 1024) return file;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, file.type === "image/png" ? "image/png" : "image/jpeg", 0.9));
    return blob ?? file;
  } catch {
    return file;
  }
}

/** Uploads photos to the media library, a few at a time, reporting progress */
export async function uploadFiles(files: File[], opts: { folder: string; onProgress?: (done: number, total: number) => void }): Promise<MediaItem[]> {
  const out: MediaItem[] = [];
  let done = 0;
  for (let i = 0; i < files.length; i += 3) {
    const batch = files.slice(i, i + 3);
    const form = new FormData();
    form.set("folder", opts.folder);
    for (const f of batch) {
      const blob = await prepare(f);
      form.append("files", blob, f.name);
    }
    const res = await fetch(`${API_BASE}/api/admin/media`, { method: "POST", body: form, credentials: "include" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(res.status, data.error ?? "Upload failed");
    out.push(...(data.items as MediaItem[]));
    done += batch.length;
    opts.onProgress?.(done, files.length);
  }
  return out;
}

/** Keep in step with MAX_VIDEO_MB in the backend (routes/admin/media.ts) */
export const MAX_VIDEO_MB = 100;

/** A still from about one second in. Null when this browser can't play the video. */
async function posterFrame(file: File): Promise<Blob | null> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  const next = (event: string) =>
    new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("timeout")), 15_000);
      video.addEventListener(event, () => (clearTimeout(timer), resolve()), { once: true });
      video.addEventListener("error", () => (clearTimeout(timer), reject(new Error("can't play"))), { once: true });
    });
  try {
    const loaded = next("loadeddata");
    video.src = url;
    await loaded;
    // An audio-only result means the picture's format isn't supported
    if (!video.videoWidth) return null;
    const seeked = next("seeked");
    video.currentTime = Math.min(1, (video.duration || 0) / 2);
    await seeked;
    const scale = Math.min(1, 1920 / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext("2d")!.drawImage(video, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.88));
  } catch {
    return null;
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}

/** iPhones record HEVC by default, which many Android phones and browsers can't play. Its name sits in the file's header or footer. */
async function isHevc(file: File) {
  const part = 4 * 1024 * 1024;
  const text = new TextDecoder("latin1");
  const chunks = file.size > part * 2 ? [file.slice(0, part), file.slice(-part)] : [file];
  for (const c of chunks) if (/hvc1|hev1/.test(text.decode(await c.arrayBuffer()))) return true;
  return false;
}

/** Uploads one video plus a still frame for its cover. XHR, because fetch can't report upload progress. */
export async function uploadVideo(file: File, opts: { folder: string; signal: AbortSignal; onProgress: (percent: number) => void }): Promise<{ video: VideoValue; warning?: string }> {
  if (!/\.(mp4|mov)$/i.test(file.name)) throw new ApiError(415, `${file.name} is not an MP4 or MOV video`);
  if (file.size > MAX_VIDEO_MB * 1024 * 1024) throw new ApiError(413, `${file.name} is ${fileSize(file.size)}. Videos can be up to ${MAX_VIDEO_MB} MB.`);

  const [frame, hevc] = await Promise.all([posterFrame(file), isHevc(file)]);
  if (!frame) throw new ApiError(422, `${file.name} can't be played in web browsers. Convert it to MP4 (H.264) and try again.`);
  opts.signal.throwIfAborted();

  const item = await new Promise<MediaItem>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const form = new FormData();
    form.set("folder", opts.folder);
    form.set("file", new File([file], file.name, { type: /\.mov$/i.test(file.name) ? "video/quicktime" : "video/mp4" }));
    xhr.open("POST", `${API_BASE}/api/admin/media/videos`);
    xhr.withCredentials = true;
    xhr.responseType = "json";
    xhr.upload.onprogress = (e) => e.lengthComputable && opts.onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => (xhr.status < 300 && xhr.response ? resolve(xhr.response) : reject(new ApiError(xhr.status, xhr.response?.error ?? (xhr.status === 413 ? "The server refused a file this large" : "Upload failed"))));
    xhr.onerror = () => reject(new ApiError(0, `The connection dropped while uploading ${file.name}. Please try again.`));
    xhr.onabort = () => reject(new DOMException("Aborted", "AbortError"));
    opts.signal.addEventListener("abort", () => xhr.abort(), { once: true });
    xhr.send(form);
  });

  // The video is safely stored by now; without a cover it still shows its first frame
  const [cover] = await uploadFiles([new File([frame], `${file.name.replace(/\.\w+$/, "")}-cover.jpg`, { type: "image/jpeg" })], { folder: opts.folder }).catch(() => []);
  return {
    video: { src: item.src, title: "", poster: cover ? toImage(cover) : null, media: item._id },
    warning: hevc ? `${file.name} is in the iPhone's HEVC format, which some phones and computers can't play. For all visitors to see it, export it as MP4 (H.264) and upload that instead.` : undefined,
  };
}

export const fileSize = (bytes?: number) => (!bytes ? "" : bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`);
