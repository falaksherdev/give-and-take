import type { Entry, Gift, Person, Row } from "./types";
export const EVENTS = [
  "Wedding",
  "Engagement",
  "Birthday",
  "Baby ceremony",
  "Eid gift",
  "Funeral",
  "New home or baby",
  "Help",
  "Loan",
];

export const rs = (n: number) => "Rs " + Number(n).toLocaleString("en-PK");
export const fmt = (d: string) =>
  new Date(d + "T00:00").toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
// Two names are the same person if they match after removing extra spaces and ignoring capital letters.
export const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

// The gifts of a person. Older entries stored a single item, so that is read too.
type OldGifts = { gifts?: Gift[]; item?: string; itemValue?: number };
export function giftsOf(p: OldGifts): Gift[] {
  if (Array.isArray(p.gifts)) return p.gifts.filter((g) => g && g.item);
  return p.item ? [{ item: p.item, value: p.itemValue || 0 }] : [];
}
// What a person gave or received: cash plus the value of the gifts you noted a value for.
export const personTotal = (p: Person) =>
  p.amount + giftsOf(p).reduce((s, g) => s + (g.value ?? 0), 0);
// One line for each gift, such as "Papa ka suit" or "Gold ring (worth Rs 60,000)".
export const giftLines = (p: Person) =>
  giftsOf(p).map((g) =>
    g.value ? `${g.item} (worth ${rs(g.value)})` : g.item,
  );
// One short line, such as "Rs 2,000 cash + Papa ka suit + Falak ka suit". Empty when there are no gifts.
export function giftDetail(p: Person): string {
  const l = giftLines(p);
  return l.length
    ? [...(p.amount > 0 ? [`${rs(p.amount)} cash`] : []), ...l].join(" + ")
    : "";
}

export function toRows(entries: Entry[]): Row[] {
  return entries
    .flatMap((e) =>
      e.people.map((p, i) => ({
        id: e.id,
        i,
        type: e.type,
        event: e.event,
        title: e.title,
        date: e.date,
        paid: e.paid,
        sync: e.sync,
        item: e.item,
        note: e.note,
        name: p.name,
        forWho: p.forWho ?? "",
        amount: personTotal(p),
        cash: p.amount,
        detail: giftDetail(p),
      })),
    )
    .sort((a, b) => b.date.localeCompare(a.date));
}

// A "gift" is not a loan and has already happened.
export const isGift = (x: Row) => x.event !== "Loan" && x.date <= today();

export function totals(rows: Row[], thisYearOnly: boolean) {
  const year = String(new Date().getFullYear());
  return rows
    .filter((x) => isGift(x) && (!thisYearOnly || x.date.startsWith(year)))
    .reduce(
      (o, x) =>
        x.type === "given"
          ? { ...o, g: o.g + x.amount }
          : { ...o, r: o.r + x.amount },
      { g: 0, r: 0 },
    );
}

export function loans(rows: Row[]) {
  return rows
    .filter((x) => x.event === "Loan" && !x.paid && x.date <= today())
    .reduce(
      (o, x) =>
        x.type === "given"
          ? { ...o, lent: o.lent + x.amount }
          : { ...o, borrowed: o.borrowed + x.amount },
      { lent: 0, borrowed: 0 },
    );
}

export function peopleStats(rows: Row[]) {
  const m = new Map<string, { name: string; g: number; r: number }>();
  rows.filter(isGift).forEach((x) => {
    const k = norm(x.name);
    const p = m.get(k) ?? { name: x.name, g: 0, r: 0 };
    if (x.type === "given") p.g += x.amount;
    else p.r += x.amount;
    m.set(k, p);
  });
  return m;
}

export function lastTime(rows: Row[], x: Row) {
  const y = rows.find((z) => norm(z.name) === norm(x.name) && isGift(z));
  return y
    ? `Last time: you ${y.type === "given" ? "gave" : "received"} ${rs(y.amount)} (${y.title || y.event}, ${fmt(y.date)})`
    : "No earlier entries with this person";
}

export type Tone = "ok" | "warn" | "info";
export function status(x: Pick<Row, "date" | "sync" | "event" | "paid">): {
  label: string;
  tone: Tone;
} {
  if (x.date > today()) return { label: "Upcoming", tone: "info" };
  if (x.sync === "failed") return { label: "Drive failed", tone: "warn" };
  if (x.sync === "pending") return { label: "Not on Drive yet", tone: "warn" };
  if (x.event === "Loan")
    return x.paid
      ? { label: "Paid back", tone: "ok" }
      : { label: "Open loan", tone: "warn" };
  return { label: "Saved", tone: "ok" };
}

export const GROUPS = ["Family", "Friend", "Neighbour", "Work"];

export type PersonSummary = {
  key: string;
  name: string;
  g: number;
  r: number;
  rows: Row[];
};
export function buildPeople(rows: Row[]): PersonSummary[] {
  const m = new Map<string, PersonSummary>();
  rows.filter(isGift).forEach((x) => {
    const k = norm(x.name);
    const p = m.get(k) ?? { key: k, name: x.name, g: 0, r: 0, rows: [] };
    if (x.type === "given") p.g += x.amount;
    else p.r += x.amount;
    p.rows.push(x);
    m.set(k, p);
  });
  return Array.from(m.values()).sort((a, b) => a.name.localeCompare(b.name));
}

export function eventTotals(rows: Row[]) {
  const m = new Map<
    string,
    { name: string; date: string; g: number; r: number; people: Set<string> }
  >();
  rows.filter(isGift).forEach((x) => {
    const k = x.title || x.event;
    const o = m.get(k) ?? {
      name: k,
      date: x.date,
      g: 0,
      r: 0,
      people: new Set<string>(),
    };
    if (x.type === "given") o.g += x.amount;
    else o.r += x.amount;
    o.people.add(norm(x.name));
    if (x.date > o.date) o.date = x.date;
    m.set(k, o);
  });
  return Array.from(m.values()).sort((a, b) => b.date.localeCompare(a.date));
}

function distance(a: string, b: string): number {
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    prev = cur;
  }
  return prev[b.length];
}
const sorted = (s: string) => s.split(" ").sort().join(" ");

// Every name you have used before (one spelling for each person).
export function allNames(rows: Row[]): string[] {
  const seen = new Map<string, string>();
  rows.forEach((r) => {
    const k = norm(r.name);
    if (k && !seen.has(k)) seen.set(k, r.name.trim().replace(/\s+/g, " "));
  });
  return Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
}

// While typing a name: which saved names match, and which ones look like a spelling mistake.
export function suggestNames(query: string, names: string[]) {
  const q = norm(query);
  const none = {
    exact: null as string | null,
    matches: [] as string[],
    similar: [] as string[],
  };
  if (!q) return none;
  const exact = names.find((n) => norm(n) === q) ?? null;
  const rest = names.filter((n) => norm(n) !== q);
  const starts = rest.filter(
    (n) =>
      norm(n)
        .split(" ")
        .some((t) => t.startsWith(q)) || norm(n).startsWith(q),
  );
  const contains = rest.filter(
    (n) => !starts.includes(n) && norm(n).includes(q),
  );
  const matches = [...starts, ...contains];
  const limit = q.length >= 9 ? 3 : q.length >= 5 ? 2 : 1;
  const similar =
    q.length < 3
      ? []
      : rest.filter((n) => {
          if (matches.includes(n)) return false;
          const m = norm(n);
          return (
            distance(q, m) <= limit || distance(sorted(q), sorted(m)) <= limit
          );
        });
  return { exact, matches, similar };
}

export type RangePerson = {
  key: string;
  name: string;
  g: number;
  r: number;
  rows: Row[];
};
export type RangeSummary = {
  people: RangePerson[];
  g: number;
  r: number;
  events: number;
};

// Everyone you gave to or received from between two dates (gifts only: no loans, nothing in the future).
export function rangeSummary(
  rows: Row[],
  from: string,
  to: string,
  asOf: string,
): RangeSummary {
  const part = rows.filter(
    (x) =>
      x.event !== "Loan" && x.date <= asOf && x.date >= from && x.date <= to,
  );
  const m = new Map<string, RangePerson>();
  part.forEach((x) => {
    const k = norm(x.name);
    const p = m.get(k) ?? {
      key: k,
      name: x.name.trim().replace(/\s+/g, " "),
      g: 0,
      r: 0,
      rows: [],
    };
    if (x.type === "given") p.g += x.amount;
    else p.r += x.amount;
    p.rows.push(x);
    m.set(k, p);
  });
  const people = Array.from(m.values()).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  return {
    people,
    g: people.reduce((s, p) => s + p.g, 0),
    r: people.reduce((s, p) => s + p.r, 0),
    events: new Set(part.map((x) => x.id)).size,
  };
}
