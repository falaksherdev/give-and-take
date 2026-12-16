"use client";
import { useMemo, useState } from "react";
import type { Row } from "@/lib/types";
import { isGift, rs } from "@/lib/utils";
import { C, Empty, GET, GIVE } from "./ui";

const sum = (l: Row[], t: "given" | "received") =>
  l.filter((x) => x.type === t).reduce((s, x) => s + x.amount, 0);

// Totals for each year, and for each type of event.
export default function YearsView({ rows }: { rows: Row[] }) {
  const gifts = useMemo(() => rows.filter(isGift), [rows]);
  const years = useMemo(
    () =>
      Array.from(new Set(gifts.map((x) => x.date.slice(0, 4))))
        .sort()
        .reverse(),
    [gifts],
  );
  const [sel, setSel] = useState("all");
  const picked = sel === "all" || years.includes(sel) ? sel : "all";
  const part =
    picked === "all" ? gifts : gifts.filter((x) => x.date.startsWith(picked));
  const g = sum(part, "given"),
    r = sum(part, "received"),
    d = r - g;
  const events = new Set(part.map((x) => x.id)).size;

  const byType = useMemo(() => {
    const m = new Map<
      string,
      { name: string; g: number; r: number; ids: Set<string> }
    >();
    part.forEach((x) => {
      const o = m.get(x.event) ?? {
        name: x.event,
        g: 0,
        r: 0,
        ids: new Set<string>(),
      };
      if (x.type === "given") o.g += x.amount;
      else o.r += x.amount;
      o.ids.add(x.id);
      m.set(x.event, o);
    });
    return Array.from(m.values()).sort((a, b) => b.g + b.r - (a.g + a.r));
  }, [part]);
  const max = Math.max(1, ...byType.flatMap((o) => [o.g, o.r]));

  if (!gifts.length)
    return (
      <div className={C.card}>
        <Empty
          title="No totals yet"
          text="Add entries to see your totals for each year."
        />
      </div>
    );
  const chip = (v: string, label: string) => (
    <button
      key={v}
      onClick={() => setSel(v)}
      className={`rounded-full px-3 py-1 text-sm font-semibold ring-1 ring-slate-300 dark:ring-slate-600 ${picked === v ? "bg-brand-700 text-white ring-0" : ""}`}
    >
      {label}
    </button>
  );
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {chip("all", "All years")}
        {years.map((y) => chip(y, y))}
      </div>
      <section className={C.card}>
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          {picked === "all" ? "All years" : picked} · {events}{" "}
          {events === 1 ? "event" : "events"}
        </p>
        <div className="mt-3 grid grid-cols-3 gap-2">
          <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800">
            <p className="text-xs text-slate-500">You gave</p>
            <p className={`text-sm font-bold ${GIVE}`}>{rs(g)}</p>
          </div>
          <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800">
            <p className="text-xs text-slate-500">You received</p>
            <p className={`text-sm font-bold ${GET}`}>{rs(r)}</p>
          </div>
          <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800">
            <p className="text-xs text-slate-500">
              {d === 0 ? "Balance" : d > 0 ? "Received more" : "Gave more"}
            </p>
            <p className="text-sm font-bold">
              {d === 0 ? "Even" : rs(Math.abs(d))}
            </p>
          </div>
        </div>
      </section>
      <section className={C.card}>
        <h2 className="mb-1 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          By type of event
        </h2>
        {byType.map((o) => (
          <div
            key={o.name}
            className="border-t border-slate-100 py-3 first:border-0 dark:border-slate-800"
          >
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 font-semibold">{o.name}</span>
              <span className="shrink-0 text-xs text-slate-500">
                {o.ids.size} {o.ids.size === 1 ? "event" : "events"}
              </span>
            </div>
            {[
              ["Received", o.r, "bg-emerald-500", GET],
              ["Given", o.g, "bg-rose-500", GIVE],
            ].map(([label, v, bar, text]) => (
              <div key={label as string} className="mt-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-500">{label as string}</span>
                  <span className={`font-semibold ${text as string}`}>
                    {rs(v as number)}
                  </span>
                </div>
                <div className="mt-0.5 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className={`h-1.5 rounded-full ${bar as string}`}
                    style={{ width: `${((v as number) / max) * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        ))}
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          Loans and upcoming events are not included.
        </p>
      </section>
      {picked === "all" && years.length > 1 && (
        <section className={C.card}>
          <h2 className="mb-1 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Year by year
          </h2>
          {years.map((y) => {
            const p = gifts.filter((x) => x.date.startsWith(y));
            return (
              <button
                key={y}
                onClick={() => setSel(y)}
                className="flex w-full items-center justify-between gap-3 border-t border-slate-100 py-3 text-left first:border-0 dark:border-slate-800"
              >
                <span className="font-semibold">{y}</span>
                <span className="text-right text-sm">
                  <span className={`block font-semibold ${GET}`}>
                    Received {rs(sum(p, "received"))}
                  </span>
                  <span className={`block font-semibold ${GIVE}`}>
                    Given {rs(sum(p, "given"))}
                  </span>
                </span>
              </button>
            );
          })}
        </section>
      )}
    </div>
  );
}
