import { ObjectId, type Document, type WithId } from "mongodb";
import type { Entry, EntryInput, Gift } from "./types";
import { giftsOf } from "./utils";
const str = (v: unknown, max: number) =>
  typeof v === "string" ? v.trim().slice(0, max) : "";

// Checks and cleans what the browser sends. Returns null if it is not valid.
export function parseInput(body: unknown): EntryInput | null {
  if (!body || typeof body !== "object") return null;
  const o = body as Record<string, unknown>;
  if (o.type !== "given" && o.type !== "received") return null;
  const date = str(o.date, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const event = str(o.event, 30);
  if (!event || !Array.isArray(o.people)) return null;
  const people = o.people
    .slice(0, 50)
    .map((p) => {
      const q = (p ?? {}) as Record<string, unknown>;
      const amount = Number(q.amount);
      const gifts: Gift[] = [];
      const add = (item: string, v: unknown) => {
        const n = Number(v);
        if (item)
          gifts.push({
            item,
            value: Number.isFinite(n) && n > 0 ? Math.round(n) : 0,
          });
      };
      if (Array.isArray(q.gifts))
        q.gifts.slice(0, 30).forEach((x) => {
          const o = (x ?? {}) as Record<string, unknown>;
          add(str(o.item, 60), o.value);
        });
      else add(str(q.item, 60), q.itemValue); // older entries and backups stored one item
      return {
        name: str(q.name, 60),
        forWho: str(q.forWho, 40),
        amount: Number.isFinite(amount) && amount > 0 ? Math.round(amount) : 0,
        gifts,
      };
    })
    .filter((p) => p.name);
  const item = str(o.item, 80);
  if (
    !people.length ||
    (!item && !people.some((p) => p.amount > 0 || p.gifts.length))
  )
    return null;
  return {
    type: o.type,
    event,
    title: str(o.title, 40),
    date,
    item,
    note: str(o.note, 200),
    people,
  };
}

export function toEntry(d: WithId<Document>): Entry {
  return {
    id: d._id.toString(),
    type: d.type,
    event: d.event,
    title: d.title ?? "",
    date: d.date,
    item: d.item ?? "",
    note: d.note ?? "",
    people: (
      d.people as {
        name: string;
        amount?: number;
        forWho?: string;
        gifts?: Gift[];
        item?: string;
        itemValue?: number;
      }[]
    ).map((p) => ({
      name: p.name,
      amount: p.amount ?? 0,
      forWho: p.forWho ?? "",
      gifts: giftsOf(p),
    })),
    paid: !!d.paid,
    deletedAt: d.deletedAt ? new Date(d.deletedAt).toISOString() : null,
    sync: d.sync === "synced" || d.sync === "failed" ? d.sync : "pending",
    driveUrl: d.driveUrl ?? "",
    syncError: d.syncError ?? "",
  };
}

export const isId = (id: string) => ObjectId.isValid(id);
