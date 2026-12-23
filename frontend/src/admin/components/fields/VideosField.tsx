"use client";

import { FilmSlateIcon, PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { DragHandle, Sortable } from "@admin/components/sortable";
import { Button } from "@admin/components/ui/button";
import { Input } from "@admin/components/ui/form";
import { ApiError, mediaUrl } from "@admin/lib/api";
import { MAX_VIDEO_MB, uploadVideo, type VideoValue } from "@admin/lib/media";

/** Uploaded videos: drag to reorder, with an optional title each */
export function VideosField({ value, onChange, folder = "general" }: { value: VideoValue[] | undefined; onChange: (v: VideoValue[]) => void; folder?: string }) {
  const list = value ?? [];
  const input = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);
  const qc = useQueryClient();
  const [progress, setProgress] = useState<{ name: string; percent: number } | null>(null);

  // An upload can take minutes, so add its result to the form as it is then, not as it was at the start
  const latest = useRef({ list, onChange });
  useEffect(() => {
    latest.current = { list, onChange };
  });
  // Leaving this tab of the editor stops the upload: there is no form left to add it to
  useEffect(() => () => abort.current?.abort(), []);

  const handle = async (files: FileList | null) => {
    if (!files?.length) return;
    const controller = new AbortController();
    abort.current = controller;
    for (const file of Array.from(files)) {
      setProgress({ name: file.name, percent: 0 });
      try {
        const { video, warning } = await uploadVideo(file, { folder, signal: controller.signal, onProgress: (percent) => setProgress({ name: file.name, percent }) });
        latest.current.onChange([...latest.current.list, video]);
        toast.success(`${file.name} uploaded. Save the villa to publish it.`);
        if (warning) toast.warning(warning, { duration: 15_000 });
      } catch (err) {
        if (controller.signal.aborted) {
          toast.error("Video upload stopped because you left the Photos & videos tab.");
          return;
        }
        toast.error(err instanceof ApiError ? err.message : `Couldn't upload ${file.name}`);
      }
    }
    setProgress(null);
    if (input.current) input.current.value = "";
    void qc.invalidateQueries({ queryKey: ["media"] });
  };

  return (
    <div>
      {list.length > 0 && (
        <Sortable
          grid
          items={list}
          getId={(v, i) => `${v.src}#${i}`}
          onReorder={onChange}
          className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"
          render={(v, i, handle) => (
            <div className="overflow-hidden rounded-[10px] border border-line bg-white">
              <video src={mediaUrl(v.src)} poster={v.poster ? mediaUrl(v.poster.src) : undefined} controls preload="none" className="aspect-video w-full bg-ink object-contain" />
              <div className="flex items-center gap-1 px-1.5 py-1.5">
                <DragHandle handle={handle} />
                <Input
                  value={v.title ?? ""}
                  placeholder="Title (optional), e.g. Pool tour"
                  aria-label="Video title"
                  onChange={(e) => onChange(list.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))}
                />
                <button type="button" aria-label="Remove video" className="grid size-8 shrink-0 place-items-center rounded-[6px] text-error hover:bg-error-soft" onClick={() => onChange(list.filter((_, j) => j !== i))}>
                  <TrashIcon className="size-4" />
                </button>
              </div>
            </div>
          )}
        />
      )}
      {progress ? (
        <div className="mt-3 max-w-md rounded-[10px] border border-line bg-white px-4 py-3" role="status">
          <p className="flex justify-between gap-3 text-[0.8125rem] font-semibold">
            <span className="flex min-w-0 items-center gap-2">
              <FilmSlateIcon className="size-4 shrink-0 text-gold" />
              <span className="truncate">{progress.name}</span>
            </span>
            <span className="tabular-nums">{progress.percent < 100 ? `${progress.percent}%` : "Finishing…"}</span>
          </p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-sand-deep">
            <div className="h-full bg-gold transition-[width]" style={{ width: `${progress.percent}%` }} />
          </div>
          <p className="mt-2 text-[0.75rem] text-ink-soft">Stay on this tab until the upload finishes.</p>
        </div>
      ) : (
        <Button variant="secondary" size="sm" icon={<PlusIcon className="size-4" />} className={list.length ? "mt-3" : undefined} onClick={() => input.current?.click()}>
          Add videos
        </Button>
      )}
      <p className="mt-2 text-[0.75rem] text-ink-soft">MP4 or MOV, up to {MAX_VIDEO_MB} MB each.</p>
      <input ref={input} type="file" accept="video/mp4,video/quicktime,.mp4,.mov" multiple className="sr-only" onChange={(e) => void handle(e.target.files)} />
    </div>
  );
}
