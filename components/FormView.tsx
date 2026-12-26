"use client";
import { useMemo, useState } from "react";
import type { Entry, EntryInput, EntryType, Row } from "@/lib/types";
import {
  EVENTS,
  allNames,
  giftsOf,
  norm,
  peopleStats,
  rs,
  suggestNames,
  today,
} from "@/lib/utils";
import {
  C,
  DatePicker,
  EventDropdown,
  LINK,
  NameInput,
  NOTE,
  Spinner,
  seg,
} from "./ui";

type GiftRow = { item: string; value: string; fresh?: boolean };
type FormRow = {
  name: string;
  amount: string;
  forWho: string;
  gifts: GiftRow[];
};
const blank = (): FormRow => ({ name: "", amount: "", forWho: "", gifts: [] });

export default function FormView({
  initial,
  rows,
  busy,
  onSave,
  onCancel,
  onError,
}: {
  initial: Entry | null;
  rows: Row[];
  busy: boolean;
  onSave: (input: EntryInput) => Promise<void>;
  onCancel: () => void;
  onError: (msg: string) => void;
}) {
  const [type, setType] = useState<EntryType>(initial?.type ?? "given");
  const [event, setEvent] = useState(initial?.event ?? EVENTS[0]);
  const [title, setTitle] = useState(initial?.title ?? "");
  const [date, setDate] = useState(initial?.date ?? today());
  const [item, setItem] = useState(initial?.item ?? "");
  const [note, setNote] = useState(initial?.note ?? "");
  const [people, setPeople] = useState<FormRow[]>(
    initial
      ? initial.people.map((p) => ({
          name: p.name,
          amount: p.amount ? String(p.amount) : "",
          forWho: p.forWho ?? "",
          gifts: giftsOf(p).map((x) => ({
            item: x.item,
            value: x.value ? String(x.value) : "",
          })),
        }))
      : [blank()],
  );
  const g = type === "given";

  // Custom events you used before stay in the list.
  const options = useMemo(() => {
    const extra = new Set<string>();
    rows.forEach((r) => {
      if (!EVENTS.includes(r.event)) extra.add(r.event);
    });
    if (!EVENTS.includes(event)) extra.add(event);
    return [...EVENTS, ...Array.from(extra)];
  }, [rows, event]);
  const stats = useMemo(() => peopleStats(rows), [rows]);
  const names = useMemo(() => allNames(rows), [rows]);

  const change = (i: number, fn: (r: FormRow) => FormRow) =>
    setPeople((p) => p.map((r, j) => (j === i ? fn(r) : r)));
  const setRow = (i: number, k: "name" | "amount" | "forWho", v: string) =>
    change(i, (r) => ({ ...r, [k]: v }));
  const setGift = (i: number, j: number, k: "item" | "value", v: string) =>
    change(i, (r) => ({
      ...r,
      gifts: r.gifts.map((x, n) =>
        n === j ? { ...x, [k]: v, fresh: false } : x,
      ),
    }));
  const addGift = (i: number) =>
    change(i, (r) => ({
      ...r,
      gifts: [...r.gifts, { item: "", value: "", fresh: true }],
    }));
  const removeGift = (i: number, j: number) =>
    change(i, (r) => ({ ...r, gifts: r.gifts.filter((_, n) => n !== j) }));

  async function submit() {
    // Same person, same spelling: remove extra spaces and use the spelling you saved before.
    const canon = new Map(names.map((n) => [norm(n), n]));
    const clean = (s: string) => {
      const c = s.trim().replace(/\s+/g, " ");
      return canon.get(norm(c)) ?? c;
    };
    const list = people
      .filter((r) => r.name.trim())
      .map((r) => ({
        name: clean(r.name),
        amount: Number(r.amount) || 0,
        forWho: r.forWho.trim().replace(/\s+/g, " "),
        gifts: r.gifts
          .map((x) => ({
            item: x.item.trim().replace(/\s+/g, " "),
            value: Number(x.value) || 0,
          }))
          .filter((x) => x.item),
      }));
    if (!list.length) return onError("Please enter at least one name.");
    const empty = list.find((p) => !(p.amount > 0) && p.gifts.length === 0);
    if (empty && !item.trim())
      return onError(`Please add cash or a gift for ${empty.name}.`);
    await onSave({
      type,
      event,
      title: title.trim(),
      date,
      item: item.trim(),
      note: note.trim(),
      people: list,
    });
  }

  const seenHint = new Set<string>();
  return (
    <div className={`${C.card} lg:max-w-xl`}>
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
        <button onClick={() => setType("given")} className={seg(g, true)}>
          I gave
        </button>
        <button onClick={() => setType("received")} className={seg(!g, false)}>
          I received
        </button>
      </div>
      <label className={C.lbl}>Event type</label>
      <EventDropdown value={event} options={options} onChange={setEvent} />
      <label className={C.lbl} htmlFor="tt">
        Event name{" "}
        <span className="font-normal text-slate-500">
          (optional, such as “Ali’s wedding”)
        </span>
      </label>
      <input
        id="tt"
        maxLength={40}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        className={C.inp}
      />
      <label className={C.lbl}>
        {g ? "Who did you give to?" : "Who gave to you?"}{" "}
        <span className="font-normal text-slate-500">
          (each person can have cash, gifts, or both)
        </span>
      </label>

      {people.map((r, i) => (
        <div
          key={i}
          className="mb-3 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200 dark:bg-slate-800/40 dark:ring-slate-700"
        >
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Person {i + 1}
            </span>
            {people.length > 1 && (
              <button
                type="button"
                onClick={() => setPeople((p) => p.filter((_, j) => j !== i))}
                className="text-sm font-semibold text-rose-600 dark:text-rose-400"
              >
                Remove
              </button>
            )}
          </div>
          <NameInput
            value={r.name}
            names={names}
            onChange={(v) => setRow(i, "name", v)}
          />
          {(() => {
            const sg = suggestNames(r.name, names);
            if (sg.exact || !sg.similar.length) return null;
            return (
              <div className="mt-2 rounded-lg bg-sky-50 p-2 text-sm text-sky-900 dark:bg-sky-950/50 dark:text-sky-100">
                Similar name already saved:{" "}
                {sg.similar.slice(0, 2).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setRow(i, "name", n)}
                    className="mr-2 font-semibold underline"
                  >
                    {n}
                  </button>
                ))}
                <br />
                Tap a name to use it. Keep your spelling if this is a different
                person.
              </div>
            );
          })()}
          <div className="mt-2 grid grid-cols-2 gap-2">
            <input
              type="number"
              inputMode="numeric"
              min="0"
              placeholder="Cash (Rs)"
              aria-label="Cash amount"
              value={r.amount}
              onChange={(e) => setRow(i, "amount", e.target.value)}
              className={C.inp}
            />
            <input
              maxLength={40}
              placeholder="For, such as groom"
              aria-label="For"
              value={r.forWho}
              onChange={(e) => setRow(i, "forWho", e.target.value)}
              className={C.inp}
            />
          </div>

          <p className="mt-3 text-sm font-semibold text-slate-700 dark:text-slate-200">
            Gifts <span className="font-normal text-slate-500">(optional)</span>
          </p>
          {r.gifts.map((x, j) => (
            <div key={j} className="mt-1.5 flex gap-2">
              <input
                autoFocus={x.fresh}
                maxLength={60}
                placeholder="Gift, such as papa ka suit"
                aria-label="Gift item"
                value={x.item}
                onChange={(e) => setGift(i, j, "item", e.target.value)}
                className={`${C.inp} min-w-0 flex-[2] !py-2 text-sm`}
              />
              <input
                type="number"
                inputMode="numeric"
                min="0"
                placeholder="Value (Rs)"
                aria-label="Gift value"
                value={x.value}
                onChange={(e) => setGift(i, j, "value", e.target.value)}
                className={`${C.inp} min-w-0 flex-[1.2] !py-2 text-sm`}
              />
              <button
                type="button"
                aria-label="Remove gift"
                onClick={() => removeGift(i, j)}
                className="px-1.5 text-2xl text-slate-400 hover:text-rose-500"
              >
                ×
              </button>
            </div>
          ))}
          {r.gifts.length > 0 && (
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
              Don’t know the price? Leave the value empty. The gift is still
              saved, and it is not added to your totals.
            </p>
          )}
          <button
            type="button"
            onClick={() => addGift(i)}
            className={`mt-2 text-sm font-semibold ${LINK}`}
          >
            + Add a gift (suit, gold...)
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={() => setPeople((p) => [...p, blank()])}
        className={`text-sm font-semibold ${LINK}`}
      >
        + Add another person
      </button>

      {people.map((r, i) => {
        const key = norm(r.name);
        if (seenHint.has(key)) return null;
        seenHint.add(key);
        const s = stats.get(key);
        if (!s) return null;
        const d = s.r - s.g;
        return (
          <div
            key={"h" + i}
            className="mt-2 rounded-xl bg-amber-100 p-3 text-sm text-amber-950 dark:bg-amber-950/60 dark:text-amber-100"
          >
            <b>{s.name}</b>: you gave {rs(s.g)} and received {rs(s.r)}.
            {g && d > 0 ? ` Suggested: give at least ${rs(d)}.` : ""}
          </div>
        );
      })}
      {initial?.item ? (
        <>
          <label className={C.lbl} htmlFor="it">
            Gift item for the whole event{" "}
            <span className="font-normal text-slate-500">
              (from an older entry)
            </span>
          </label>
          <input
            id="it"
            maxLength={80}
            value={item}
            onChange={(e) => setItem(e.target.value)}
            className={C.inp}
          />
        </>
      ) : null}
      <label className={C.lbl}>Date</label>
      <DatePicker value={date} onChange={setDate} />
      {date > today() && (
        <div className={NOTE}>
          This date is in the future, so it is saved as an <b>upcoming</b> event
          and is not counted in your totals yet.
        </div>
      )}
      {event === "Loan" && (
        <div className={NOTE}>
          Loans are not counted as gifts. You can mark a loan as paid back
          later.
        </div>
      )}
      <label className={C.lbl} htmlFor="nt">
        Note <span className="font-normal text-slate-500">(optional)</span>
      </label>
      <input
        id="nt"
        maxLength={200}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        className={C.inp}
      />
      <div className={`mt-6 grid gap-2 ${initial ? "grid-cols-2" : ""}`}>
        {initial && (
          <button onClick={onCancel} className={C.btn2}>
            Cancel
          </button>
        )}
        <button onClick={submit} disabled={busy} className={C.btn}>
          {busy && <Spinner />}
          {busy ? "Saving..." : initial ? "Update entry" : "Save entry"}
        </button>
      </div>
    </div>
  );
}
