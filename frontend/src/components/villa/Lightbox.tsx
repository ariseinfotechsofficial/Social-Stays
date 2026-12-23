"use client";

import { ArrowLeftIcon, ArrowRightIcon, PlayIcon, XIcon } from "@phosphor-icons/react/dist/ssr";
import useEmblaCarousel from "embla-carousel-react";
import { AnimatePresence, m } from "motion/react";
import Image from "next/image";
import { Dialog } from "radix-ui";
import { useCallback, useEffect, useState } from "react";
import type { GalleryItem } from "@/components/villa/Gallery";
import { cn } from "@/lib/utils";

/** Dragging on a player moves its timeline, not the carousel */
const notOnVideo = (_api: unknown, e: MouseEvent | TouchEvent) => !(e.target instanceof HTMLVideoElement);

/** A video's still, or its first frame when it has none */
function Still({ item, sizes, className }: { item: Extract<GalleryItem, { kind: "video" }>; sizes: string; className: string }) {
  if (item.poster) return <Image src={item.poster.src} alt="" fill sizes={sizes} className={className} />;
  return <video src={`${item.src}#t=0.1`} muted playsInline preload="metadata" className={cn("absolute inset-0 size-full", className)} />;
}

/** Full-screen viewer for photos and videos: swipe or arrow keys, thumbnails on larger screens. Loaded on first open. */
export function Lightbox({ items, start, open, onOpenChange, title }: { items: GalleryItem[]; start: number; open: boolean; onOpenChange: (o: boolean) => void; title: string }) {
  const [ref, api] = useEmblaCarousel({ loop: true, startIndex: start, duration: 28, watchDrag: notOnVideo });
  const [index, setIndex] = useState(start);

  useEffect(() => {
    if (!api) return;
    api.scrollTo(start, true);
    const onSelect = () => setIndex(api.selectedScrollSnap());
    onSelect();
    api.on("select", onSelect);
    return () => {
      api.off("select", onSelect);
    };
  }, [api, start]);

  const prev = useCallback(() => api?.scrollPrev(), [api]);
  const next = useCallback(() => api?.scrollNext(), [api]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") prev();
      if (e.key === "ArrowRight") next();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, prev, next]);

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <AnimatePresence>
        {open && (
          <Dialog.Portal forceMount>
            <Dialog.Content asChild forceMount aria-describedby={undefined}>
              <m.div
                className="fixed inset-0 z-[90] flex flex-col bg-night text-white"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.35 }}
                data-lenis-prevent
              >
                <Dialog.Title className="sr-only">{title} photos and videos</Dialog.Title>
                <div className="container-page flex h-16 shrink-0 items-center justify-between">
                  <p className="text-[0.9375rem] tabular-nums text-white/80" aria-live="polite">
                    {index + 1} / {items.length}
                  </p>
                  <Dialog.Close className="grid size-11 place-items-center rounded-full border border-white/25 hover:bg-white hover:text-ink" aria-label="Close">
                    <XIcon className="size-5" />
                  </Dialog.Close>
                </div>
                <div ref={ref} className="min-h-0 flex-1 overflow-hidden">
                  <div className="flex h-full touch-pan-y">
                    {items.map((p, i) => (
                      <figure key={i} className="relative flex h-full min-w-0 shrink-0 basis-full flex-col items-center justify-center px-4 md:px-20">
                        <div className="relative h-full max-h-[78svh] w-full">
                          {p.kind === "photo" ? (
                            <Image src={p.src} alt={p.alt} fill sizes="100vw" className="object-contain" preload={i === start} />
                          ) : i === index ? (
                            // Only the slide on screen has a player, so moving on stops the video
                            <video src={p.src} poster={p.poster?.src} controls autoPlay playsInline aria-label={p.title || `Video of ${title}`} className="absolute inset-0 size-full object-contain" />
                          ) : (
                            <Still item={p} sizes="100vw" className="object-contain" />
                          )}
                        </div>
                        <figcaption className="mt-4 text-center text-[0.9375rem] text-white/75">{p.kind === "photo" ? p.alt : p.title}</figcaption>
                      </figure>
                    ))}
                  </div>
                </div>
                <div className="flex shrink-0 items-center justify-center gap-3 py-5">
                  <button type="button" onClick={prev} aria-label="Previous" className="grid size-12 place-items-center rounded-full border border-white/25 hover:bg-white hover:text-ink">
                    <ArrowLeftIcon className="size-4" />
                  </button>
                  <div className="no-scrollbar hidden max-w-[60vw] gap-2 overflow-x-auto px-2 md:flex">
                    {items.map((p, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => api?.scrollTo(i)}
                        aria-label={`${p.kind === "video" ? "Video" : "Photo"} ${i + 1}`}
                        aria-current={i === index}
                        className={cn("relative h-12 w-[4.5rem] shrink-0 overflow-hidden rounded-[2px] transition-opacity", i === index ? "opacity-100 ring-1 ring-white" : "opacity-45 hover:opacity-80")}
                      >
                        {p.kind === "photo" ? (
                          <Image src={p.src} alt="" fill sizes="72px" className="object-cover" />
                        ) : (
                          <>
                            <Still item={p} sizes="72px" className="object-cover" />
                            <PlayIcon aria-hidden weight="fill" className="absolute inset-0 m-auto size-4 text-white drop-shadow" />
                          </>
                        )}
                      </button>
                    ))}
                  </div>
                  <button type="button" onClick={next} aria-label="Next" className="grid size-12 place-items-center rounded-full border border-white/25 hover:bg-white hover:text-ink">
                    <ArrowRightIcon className="size-4" />
                  </button>
                </div>
              </m.div>
            </Dialog.Content>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  );
}

