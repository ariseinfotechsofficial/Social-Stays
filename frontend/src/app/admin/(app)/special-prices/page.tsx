"use client";

import { TrashIcon, TrendUpIcon } from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { NoAccess } from "@admin/components/NoAccess";
import { Button } from "@admin/components/ui/button";
import { Alert, Badge, Card, Loading } from "@admin/components/ui/feedback";
import { Checkbox, Field, Input, Select } from "@admin/components/ui/form";
import { PageHeader } from "@admin/components/ui/layout";
import { useConfirm } from "@admin/components/ui/overlay";
import { ApiError, api, type ListResponse } from "@admin/lib/api";
import { useCan } from "@admin/lib/session";
import { cn, formatINR, isoDay, plural, stayDay } from "@admin/lib/utils";

type Period = { label?: string; from: string; to: string; type: "percent" | "amount"; value: number };
type Villa = { _id: string; name: string; status: string; priceFrom?: number; weekendPrice?: number; showPrice?: boolean; destination?: { name?: string }; pricePeriods?: Period[] };

const ENDPOINT = "/admin/villas";
const fetchVillas = () => api<ListResponse<Villa>>(ENDPOINT, { query: { limit: 200, sort: "order" } });

const raise = (price: number, p: Pick<Period, "type" | "value">) => Math.round(p.type === "percent" ? price * (1 + p.value / 100) : price + p.value);
const increase = (p: Period) => (p.type === "amount" ? `+${formatINR(p.value)} a night` : `+${p.value}%`);
const dates = (p: Period) => `${stayDay(p.from, "d MMM")} – ${stayDay(p.to, "d MMM yyyy")}`;
const keyOf = (p: Period) => [p.label ?? "", p.from, p.to, p.type, p.value].join("|");

const EMPTY = { label: "", from: "", to: "", type: "percent" as Period["type"], value: "" };

/** One price increase for many villas at once. It is stored on each villa, so it can still be changed there. */
export default function SpecialPricesPage() {
  const can = useCan();
  const qc = useQueryClient();
  const confirm = useConfirm();
  const allowed = can("catalog");
  const { data, isLoading, error } = useQuery({ queryKey: [ENDPOINT, "special-prices"], queryFn: fetchVillas, enabled: allowed });
  const [form, setForm] = useState(EMPTY);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  if (!allowed) return <NoAccess />;

  const villas = (data?.items ?? []).filter((v) => v.status !== "archived");
  const set = (patch: Partial<typeof EMPTY>) => setForm((f) => ({ ...f, ...patch }));

  const value = Number(form.value);
  const datesOk = Boolean(form.from && form.to && form.to >= form.from);
  const valueOk = value > 0 && (form.type === "amount" || value <= 1000);
  const clashOf = (v: Villa) => (datesOk ? v.pricePeriods?.find((p) => p.from <= form.to && form.from <= p.to) : undefined);
  const canPick = (v: Villa) => Boolean(v.priceFrom) && !clashOf(v);

  const available = villas.filter(canPick);
  const chosen = available.filter((v) => picked.has(v._id));
  const all = available.length > 0 && chosen.length === available.length;
  const hidden = chosen.filter((v) => !v.showPrice).length;

  const toggle = (id: string) =>
    setPicked((cur) => {
      const next = new Set(cur);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  /** Saves each villa in turn from its latest saved periods, and names any that failed */
  const updateEach = async (ids: string[], change: (periods: Period[]) => Period[]) => {
    const failed: string[] = [];
    let done = 0;
    const fresh = new Map((await fetchVillas()).items.map((v) => [v._id, v]));
    for (const id of ids) {
      const v = fresh.get(id);
      if (!v) continue;
      try {
        await api(`${ENDPOINT}/${id}`, { method: "PATCH", json: { pricePeriods: change(v.pricePeriods ?? []) } });
        done++;
      } catch (e) {
        failed.push(`${v.name}: ${e instanceof ApiError ? e.message : "couldn't save"}`);
      }
    }
    await qc.invalidateQueries({ queryKey: [ENDPOINT] });
    return { done, failed };
  };

  const run = async (ids: string[], change: (periods: Period[]) => Period[], success: (n: number) => string) => {
    setBusy(true);
    try {
      const { done, failed } = await updateEach(ids, change);
      if (done) toast.success(success(done));
      if (failed.length) toast.error(`Not changed: ${failed.join("; ")}`, { duration: 15_000 });
      return !failed.length;
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Couldn't save. Please try again.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const apply = async () => {
    const period: Period = { label: form.label.trim(), from: form.from, to: form.to, type: form.type, value };
    const ok = await confirm({
      title: `Increase prices for ${plural(chosen.length, "villa")}?`,
      body: `${increase(period)} for the nights ${dates(period)}. Normal prices come back by themselves afterwards.`,
      confirmLabel: "Increase prices",
    });
    if (!ok) return;
    const saved = await run(
      chosen.map((v) => v._id),
      (periods) => [...periods, period],
      (n) => `Prices increased for ${plural(n, "villa")}`,
    );
    if (saved) {
      setForm(EMPTY);
      setPicked(new Set());
    }
  };

  // The same increase on several villas is one row, so it can be removed from all of them together
  const groups = new Map<string, { period: Period; villas: Villa[] }>();
  const today = isoDay(new Date());
  for (const v of villas)
    for (const p of v.pricePeriods ?? []) {
      if (p.to < today) continue;
      const g = groups.get(keyOf(p)) ?? { period: p, villas: [] };
      g.villas.push(v);
      groups.set(keyOf(p), g);
    }
  const current = [...groups.entries()].sort(([, a], [, b]) => a.period.from.localeCompare(b.period.from));

  const remove = async (key: string, g: { period: Period; villas: Villa[] }) => {
    const ok = await confirm({
      title: `Remove this increase from ${plural(g.villas.length, "villa")}?`,
      body: `${g.period.label ? `${g.period.label}: ` : ""}${increase(g.period)}, ${dates(g.period)}. These nights go back to the normal price.`,
      confirmLabel: "Remove",
      danger: true,
    });
    if (!ok) return;
    await run(
      g.villas.map((v) => v._id),
      (periods) => periods.filter((p) => keyOf(p) !== key),
      (n) => `Increase removed from ${plural(n, "villa")}`,
    );
  };

  return (
    <>
      <PageHeader title="Special prices" description="Increase prices for many villas at once for a season or festival. To change just one villa, open it and go to Prices & owner." />
      {isLoading ? (
        <Loading />
      ) : error ? (
        <Alert tone="error">Couldn&apos;t load the villas: {error.message}</Alert>
      ) : (
        <div className="space-y-5">
          <Card title="1. Dates and increase">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
              <Field label="Name" htmlFor="sp-label" help="For your team only">
                <Input id="sp-label" value={form.label} maxLength={80} placeholder="e.g. New Year" onChange={(e) => set({ label: e.target.value })} />
              </Field>
              <Field label="First night" htmlFor="sp-from">
                <Input id="sp-from" type="date" min={today} value={form.from} onChange={(e) => set({ from: e.target.value })} />
              </Field>
              <Field label="Last night" htmlFor="sp-to" help="This night is included" error={form.from && form.to && !datesOk ? "Must be on or after the first night" : undefined}>
                <Input id="sp-to" type="date" min={form.from || today} value={form.to} onChange={(e) => set({ to: e.target.value })} />
              </Field>
              <Field label="Increase by" htmlFor="sp-type">
                <Select id="sp-type" value={form.type} onChange={(e) => set({ type: e.target.value as Period["type"] })}>
                  <option value="percent">Percentage (%)</option>
                  <option value="amount">Amount (₹ per night)</option>
                </Select>
              </Field>
              <Field label="How much" htmlFor="sp-value" error={form.value && !valueOk ? (value > 1000 ? "Up to 1000%" : "Enter a number above 0") : undefined}>
                <Input id="sp-value" type="number" min={1} inputMode="decimal" value={form.value} placeholder={form.type === "percent" ? "e.g. 20" : "e.g. 3000"} onChange={(e) => set({ value: e.target.value })} />
              </Field>
            </div>
          </Card>

          <Card
            padded={false}
            title="2. Choose villas"
            action={
              <Checkbox checked={all} onChange={() => setPicked(all ? new Set() : new Set(available.map((v) => v._id)))} label={<span className="font-semibold">Select all ({available.length})</span>} />
            }
          >
            <ul className="divide-y divide-line">
              {villas.map((v) => {
                const clash = clashOf(v);
                const ok = canPick(v);
                const on = ok && picked.has(v._id);
                const price = (n: number) => (on && valueOk ? `${formatINR(n)} → ${formatINR(raise(n, { type: form.type, value }))}` : formatINR(n));
                return (
                  <li key={v._id} className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3", on && "bg-sand/60")}>
                    <div className={cn("min-w-56 flex-1", !ok && "pointer-events-none opacity-55")}>
                      <Checkbox
                        checked={on}
                        onChange={() => ok && toggle(v._id)}
                        className="w-full"
                        label={
                          <span className="min-w-0">
                            <span className="block font-semibold">{v.name}</span>
                            <span className="block text-[0.8125rem] text-ink-soft">{v.destination?.name}</span>
                          </span>
                        }
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {v.status !== "live" && <Badge>{v.status === "draft" ? "Draft" : "Coming soon"}</Badge>}
                      {!v.showPrice && <Badge tone="warn">Price hidden on website</Badge>}
                    </div>
                    <p className="w-full text-[0.8125rem] tabular-nums sm:w-72 sm:text-right">
                      {clash ? (
                        <span className="text-error">
                          Already {increase(clash)} on {dates(clash)}
                        </span>
                      ) : v.priceFrom ? (
                        <>
                          <span className="block">Weekday {price(v.priceFrom)}</span>
                          {v.weekendPrice ? <span className="block text-ink-soft">Weekend {price(v.weekendPrice)}</span> : null}
                        </>
                      ) : (
                        <span className="text-error">No price set yet</span>
                      )}
                    </p>
                  </li>
                );
              })}
            </ul>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-4">
              <p className="text-[0.8125rem] text-ink-soft">
                {plural(chosen.length, "villa")} selected.
                {hidden > 0 && ` ${hidden === chosen.length ? "Their" : `${hidden} of their`} prices are hidden on the website, so guests won't see the increase until "Show price on website" is on.`}
              </p>
              <Button icon={<TrendUpIcon className="size-4" />} loading={busy} disabled={!chosen.length || !datesOk || !valueOk} onClick={apply}>
                Increase prices
              </Button>
            </div>
          </Card>

          <Card padded={false} title="Current and upcoming increases">
            {current.length ? (
              <ul className="divide-y divide-line">
                {current.map(([key, g]) => (
                  <li key={key} className="flex items-center gap-4 px-5 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">
                        {[g.period.label, dates(g.period), increase(g.period)].filter(Boolean).join(" · ")}
                      </p>
                      <p className="text-[0.8125rem] text-ink-soft">
                        {plural(g.villas.length, "villa")}: {g.villas.map((v) => v.name).join(", ")}
                      </p>
                    </div>
                    <Button variant="danger" size="sm" icon={<TrashIcon className="size-4" />} disabled={busy} onClick={() => remove(key, g)}>
                      Remove
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-5 py-4 text-[0.875rem] text-ink-soft">None yet. Increases you add here, or on a villa, are listed until their last night.</p>
            )}
          </Card>
        </div>
      )}
    </>
  );
}
