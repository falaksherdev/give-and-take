"use client";
import { useMemo, useState } from "react";
import type { Row } from "@/lib/types";
import { fmt, isGift, rangeSummary, rs, today } from "@/lib/utils";
import PdfButton from "./PdfButton";
import { C, DatePicker, Empty, GET, GIVE, LINK } from "./ui";

type Sort = "name" | "given" | "received";

// Everyone you gave to or received from between two dates, on screen and as one PDF.
export default function StatementView({
  rows,
  onBack,
}: {
  rows: Row[];
  onBack: () => void;
}) {
  const t = today();
  const year = new Date().getFullYear();
  const earliest = useMemo(
    () => rows.filter(isGift).reduce((m, x) => (x.date < m ? x.date : m), t),
    [rows, t],
  );
  const [from, setFrom] = useState(`${year}-01-01`);
  const [to, setTo] = useState(t);
  const [details, setDetails] = useState(true);
  const [sort, setSort] = useState<Sort>("name");
  const [open, setOpen] = useState<string | null>(null);

  const bad = from > to;
  const s = useMemo(
    () =>
      bad ? rangeSummary([], from, to, t) : rangeSummary(rows, from, to, t),
    [rows, from, to, t, bad],
  );
  const people = useMemo(() => {
    const l = [...s.people];
    if (sort === "given") l.sort((a, b) => b.g - a.g);
    else if (sort === "received") l.sort((a, b) => b.r - a.r);
    return l;
  }, [s, sort]);
  const d = s.r - s.g;

  const preset = (label: string, f: string, e: string) => (
    <button
      key={label}
      onClick={() => {
        setFrom(f);
        setTo(e);
      }}
      className={`rounded-full px-3 py-1 text-sm font-semibold ring-1 ring-slate-300 dark:ring-slate-600 ${from === f && to === e ? "bg-brand-700 text-white ring-0" : ""}`}
    >
      {label}
    </button>
  );

  return (
    <div className="space-y-4 lg:max-w-3xl">
      <button onClick={onBack} className={`text-sm font-semibold ${LINK}`}>
        ← Back to More
      </button>
      <section className={C.card}>
        <h2 className="font-bold">Choose the dates</h2>
        <div className="mt-2 flex flex-wrap gap-2">
          {preset("This year", `${year}-01-01`, t)}
          {preset("Last year", `${year - 1}-01-01`, `${year - 1}-12-31`)}
          {preset("All time", earliest, t)}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-200">
              From
            </label>
            <DatePicker value={from} onChange={setFrom} align="left" />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-200">
              To
            </label>
            <DatePicker value={to} onChange={setTo} align="right" />
          </div>
        </div>
        {bad && (
          <p className="mt-3 rounded-lg bg-amber-100 p-3 text-sm text-amber-950 dark:bg-amber-950/60 dark:text-amber-100">
            The start date must be before the end date.
          </p>
        )}
      </section>

      {!bad && (
        <>
          <section className={C.card}>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {fmt(from)} to {fmt(to)} · {s.people.length}{" "}
              {s.people.length === 1 ? "person" : "people"} · {s.events}{" "}
              {s.events === 1 ? "event" : "events"}
            </p>
            <div className="mt-3 grid grid-cols-3 gap-2">
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800">
                <p className="text-xs text-slate-500">You gave</p>
                <p className={`text-sm font-bold ${GIVE}`}>{rs(s.g)}</p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800">
                <p className="text-xs text-slate-500">You received</p>
                <p className={`text-sm font-bold ${GET}`}>{rs(s.r)}</p>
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
            <label className="mt-3 flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={details}
                onChange={(e) => setDetails(e.target.checked)}
                className="h-4 w-4 accent-[#264270]"
              />
              Include the events of each person in the PDF
            </label>
            <PdfButton
              url={`/api/statement?from=${from}&to=${to}&details=${details ? 1 : 0}&asof=${t}`}
              filename={`statement_${from}_to_${to}.pdf`}
              label="Download statement (PDF)"
              className={`${C.btn} mt-3 w-full`}
              version={`${from}|${to}|${details}|${s.g}|${s.r}|${s.people.length}`}
            />
          </section>

          <section className={C.card}>
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Everyone in this period
              </h2>
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as Sort)}
                aria-label="Sort"
                className={`${C.inp} !w-auto !py-1.5 text-sm`}
              >
                <option value="name">By name</option>
                <option value="given">Most given</option>
                <option value="received">Most received</option>
              </select>
            </div>
            {people.length === 0 ? (
              <Empty
                title="No gifts in these dates"
                text="Try a longer period."
              />
            ) : (
              people.map((p) => {
                const b = p.r - p.g;
                const isOpen = open === p.key;
                return (
                  <div
                    key={p.key}
                    className="border-t border-slate-100 first:border-0 dark:border-slate-800"
                  >
                    <button
                      onClick={() => setOpen(isOpen ? null : p.key)}
                      aria-expanded={isOpen}
                      className="flex w-full items-center justify-between gap-3 py-3 text-left"
                    >
                      <span className="min-w-0">
                        <span className="block font-semibold">{p.name}</span>
                        <span className="block text-sm text-slate-500 dark:text-slate-400">
                          Gave {rs(p.g)} · Received {rs(p.r)}
                        </span>
                      </span>
                      <span
                        className={`shrink-0 whitespace-nowrap text-right text-sm font-semibold ${b >= 0 ? GET : GIVE}`}
                      >
                        {b === 0 ? (
                          "Even"
                        ) : (
                          <>
                            {rs(Math.abs(b))}
                            <span className="block text-xs font-normal text-slate-500">
                              {b > 0 ? "They gave more" : "You gave more"}
                            </span>
                          </>
                        )}
                      </span>
                    </button>
                    {isOpen && (
                      <div className="mb-3 rounded-lg bg-slate-50 px-3 py-1 dark:bg-slate-800/50">
                        {[...p.rows]
                          .sort((a, c) => a.date.localeCompare(c.date))
                          .map((x) => (
                            <div
                              key={x.id + x.i}
                              className="flex items-start justify-between gap-3 py-1.5 text-sm"
                            >
                              <span className="min-w-0">
                                {x.title || x.event}
                                {x.forWho && (
                                  <span className="text-slate-400">
                                    {" "}
                                    · {x.forWho}
                                  </span>
                                )}
                                {x.detail && (
                                  <span className="block text-xs text-slate-500">
                                    {x.detail}
                                  </span>
                                )}
                                <span className="block text-xs text-slate-500">
                                  {fmt(x.date)}
                                </span>
                              </span>
                              <span
                                className={`shrink-0 whitespace-nowrap font-medium ${x.type === "given" ? GIVE : GET}`}
                              >
                                {x.amount ? rs(x.amount) : "Gift"}
                                <span className="block text-right text-xs font-normal text-slate-500">
                                  {x.type === "given"
                                    ? "You gave"
                                    : "You received"}
                                </span>
                              </span>
                            </div>
                          ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
            {people.length > 0 && (
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                Loans and upcoming events are not included.
              </p>
            )}
          </section>
        </>
      )}
    </div>
  );
}
