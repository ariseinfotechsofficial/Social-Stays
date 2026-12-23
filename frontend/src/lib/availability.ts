"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";

/** Blocked nights ("yyyy-MM-dd") per villa slug */
type Unavailable = Record<string, Set<string>>;

export type Availability = { status: "idle" | "loading" | "ready" | "error"; nights: Unavailable };

const MAX_AGE = 60_000;
let cached: { at: number; nights: Unavailable } | undefined;
let pending: Promise<Unavailable> | undefined;

/** One request shared by every form on the page, fresh for a minute */
function load() {
  if (cached && Date.now() - cached.at < MAX_AGE) return Promise.resolve(cached.nights);
  pending ??= api<{ unavailable: Record<string, string[]> }>("/availability", { cache: "no-store" })
    .then(({ unavailable }) => {
      const nights = Object.fromEntries(Object.entries(unavailable).map(([slug, days]) => [slug, new Set(days)]));
      cached = { at: Date.now(), nights };
      return nights;
    })
    .finally(() => {
      pending = undefined;
    });
  return pending;
}

/** Which nights each villa is taken, straight from the API rather than from a cached page. `key` asks again when it changes. */
export function useAvailability(enabled: boolean, key = ""): Availability {
  const [state, setState] = useState<Availability>({ status: "idle", nights: {} });
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    load()
      .then((nights) => live && setState({ status: "ready", nights }))
      .catch(() => live && setState((s) => (s.status === "ready" ? s : { status: "error", nights: {} })));
    return () => {
      live = false;
    };
  }, [enabled, key]);
  return enabled && state.status === "idle" ? { ...state, status: "loading" } : state;
}

export const isTaken = (blocked: Set<string> | undefined, nights: string[]) => Boolean(blocked && nights.some((n) => blocked.has(n)));
