"use client";

import { ImagesIcon, PlayIcon } from "@phosphor-icons/react/dist/ssr";
import dynamic from "next/dynamic";
import Image from "next/image";
import { ViewTransition, useState } from "react";
import type { Photo, Video } from "@/data/types";

const Lightbox = dynamic(() => import("@/components/villa/Lightbox").then((mod) => mod.Lightbox), { ssr: false });

/** One slide of the gallery */
export type GalleryItem = ({ kind: "photo" } & Photo) | ({ kind: "video" } & Video);

/** Cover photo, then the first video so it's seen without opening the gallery, a photo, the other videos and the remaining photos */
function arrange(photos: Photo[], videos: Video[]): GalleryItem[] {
  const p = photos.map((x): GalleryItem => ({ kind: "photo", ...x }));
  const v = videos.map((x): GalleryItem => ({ kind: "video", ...x }));
  return [...p.slice(0, 1), ...v.slice(0, 1), ...p.slice(1, 2), ...v.slice(1), ...p.slice(2)];
}

/** A photo, or a video's cover with a play button */
function Tile({ item, title, sizes, preload, className }: { item: GalleryItem; title: string; sizes: string; preload?: boolean; className: string }) {
  const img = { fill: true, sizes, preload, className };
  if (item.kind === "photo") return <Image src={item.src} alt={item.alt} {...img} />;
  return (
    <>
      {item.poster ? (
        <Image src={item.poster.src} alt={item.title || `Video of ${title}`} {...img} />
      ) : (
        <video src={`${item.src}#t=0.1`} muted playsInline preload="metadata" className={`absolute inset-0 size-full ${className}`} />
      )}
      <span className="absolute inset-0 grid place-items-center bg-night/15">
        <span className="grid size-14 place-items-center rounded-full bg-white/95 text-ink shadow-[0_8px_24px_-8px_rgb(42_36_27/0.6)] transition-transform duration-500 ease-out-expo group-hover:scale-110">
          <PlayIcon weight="fill" className="size-5 translate-x-px" />
        </span>
      </span>
    </>
  );
}

/** Villa spotlight: one large photo with two smaller tiles below. Every photo and video opens the lightbox. */
export function Gallery({ photos, videos, title, morphName }: { photos: Photo[]; videos: Video[]; title: string; morphName?: string }) {
  const items = arrange(photos, videos);
  const openLabel = (i: number) => (items[i].kind === "video" ? `Play video: ${items[i].title || title}` : `Open photo ${i + 1} of ${items.length}`);
  const [open, setOpen] = useState(false);
  const [lightboxLoaded, setLightboxLoaded] = useState(false);
  const [start, setStart] = useState(0);

  const show = (i: number) => {
    setStart(i);
    setLightboxLoaded(true);
    setOpen(true);
  };

  const first = (
    <Tile
      item={items[0]}
      title={title}
      preload
      sizes="(min-width: 1024px) 46vw, 100vw"
      className="object-cover transition-transform duration-[1400ms] ease-out-expo group-hover:scale-[1.03]"
    />
  );

  return (
    <>
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
        <button type="button" onClick={() => show(0)} className="group relative col-span-2 aspect-[4/3] overflow-hidden rounded-[14px] bg-sand-deep" aria-label={openLabel(0)}>
          {morphName ? (
            <ViewTransition name={morphName} share="morph" default="none">
              {first}
            </ViewTransition>
          ) : (
            first
          )}
        </button>
        {items.slice(1, 3).map((p, i) => (
          <button
            key={i}
            type="button"
            onClick={() => show(i + 1)}
            className="group relative aspect-[7/5] overflow-hidden rounded-[14px] bg-sand-deep"
            aria-label={openLabel(i + 1)}
          >
            <Tile item={p} title={title} sizes="(min-width: 1024px) 23vw, 50vw" className="object-cover transition-transform duration-[1400ms] ease-out-expo group-hover:scale-[1.04]" />
            {i === 1 && items.length > 3 && (
              <span className="absolute right-3 bottom-3 inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-[0.875rem] font-semibold text-ink shadow-[0_8px_24px_-12px_rgb(42_36_27/0.5)] transition-colors group-hover:bg-ink group-hover:text-white">
                <ImagesIcon className="size-[1.05rem]" /> All {items.length} {videos.length ? "photos & videos" : "photos"}
              </span>
            )}
          </button>
        ))}
      </div>

      {lightboxLoaded && <Lightbox items={items} start={start} open={open} onOpenChange={setOpen} title={title} />}
    </>
  );
}
