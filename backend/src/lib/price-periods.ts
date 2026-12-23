import { parseDay } from "../services/dates.js";
import { HttpError } from "./http.js";

export type PricePeriod = { label: string; from: string; to: string; type: "percent" | "amount"; value: number };

/**
 * Checks the special price periods sent by the villa editor. Dates are "yyyy-MM-dd" nights, both ends included.
 * Periods can't overlap, so every night has exactly one price.
 */
export function cleanPricePeriods(input: unknown): PricePeriod[] {
  if (input === undefined || input === null) return [];
  if (!Array.isArray(input)) throw new HttpError(422, "Special prices must be a list");
  const fail = (i: number, field: string, message: string): never => {
    throw new HttpError(422, `Special price ${i + 1}: ${message}`, { [`pricePeriods.${i}.${field}`]: [message] });
  };

  const periods = input.map((raw, i): PricePeriod => {
    const p = (raw ?? {}) as Record<string, unknown>;
    const from = String(p.from ?? "").slice(0, 10);
    const to = String(p.to ?? "").slice(0, 10);
    if (!parseDay(from)) fail(i, "from", "choose the first night");
    if (!parseDay(to)) fail(i, "to", "choose the last night");
    if (to < from) fail(i, "to", "the last night must be on or after the first night");
    const type = p.type === "amount" ? "amount" : "percent";
    const value = Number(p.value);
    if (!Number.isFinite(value) || value <= 0) fail(i, "value", "enter an increase above 0");
    if (type === "percent" && value > 1000) fail(i, "value", "enter a percentage up to 1000");
    return { label: String(p.label ?? "").trim().slice(0, 80), from, to, type, value };
  });

  periods.forEach((p, i) => {
    const clash = periods.findIndex((other, j) => j < i && other.from <= p.to && p.from <= other.to);
    if (clash >= 0) fail(i, "from", `these dates overlap with special price ${clash + 1}`);
  });
  return periods;
}
