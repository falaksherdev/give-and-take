import { ObjectId, type Document } from "mongodb";
import { getDb } from "./mongodb";
import { parseInput, toEntry } from "./entries";
import { BACKUP_NAME, OLDER_NAME, readBackupFile, writeBackupFile } from "./drive";
import { norm } from "./utils";

type Profile = { userEmail: string; groups: { key: string; group: string }[] };
const GROUPS = ["Family", "Friend", "Neighbour", "Work"];
const THIRTY_DAYS = 30 * 24 * 60 * 60 * 1000;

const countOf = (text: string | null) => {
  if (!text) return 0;
  try {
    const j = JSON.parse(text) as { entries?: unknown };
    return Array.isArray(j.entries) ? j.entries.length : 0;
  } catch {
    return 0;
  }
};

// Saves everything (including the trash) to one file in your Drive.
export async function saveBackup(email: string): Promise<string> {
  const db = await getDb();
  const docs = await db.collection("entries").find({ userEmail: email }).toArray();
  const profile = await db.collection<Profile>("profiles").findOne({ userEmail: email });
  const savedAt = new Date().toISOString();
  const data = {
    app: "give-and-take", version: 1, savedAt,
    entries: docs.map((d) => ({ ...toEntry(d), driveFileId: typeof d.driveFileId === "string" ? d.driveFileId : "" })),
    groups: profile?.groups ?? [],
  };

  // Safety: if the new data is much smaller than the last backup, something may have gone wrong
  // with the database. Keep the bigger copy in a second file before replacing it.
  const old = await readBackupFile(email, BACKUP_NAME);
  const oldCount = countOf(old);
  if (old && oldCount - data.entries.length >= 3 && data.entries.length < oldCount * 0.8) {
    if (countOf(await readBackupFile(email, OLDER_NAME)) < oldCount) await writeBackupFile(email, OLDER_NAME, old);
  }

  await writeBackupFile(email, BACKUP_NAME, JSON.stringify(data));
  await db.collection("google_tokens").updateOne({ userEmail: email }, { $set: { backupAt: new Date() } });
  return savedAt;
}

// Adds back anything from the backup that is missing in the database. Nothing is changed or deleted.
export async function restoreBackup(email: string, which: "main" | "older") {
  const text = await readBackupFile(email, which === "older" ? OLDER_NAME : BACKUP_NAME);
  if (!text) throw new Error(which === "older" ? "There is no older backup file in your Drive." : "No backup file found in your Drive yet.");
  let j: { entries?: unknown; groups?: unknown };
  try { j = JSON.parse(text); } catch { throw new Error("The backup file is damaged and cannot be read."); }
  const list = Array.isArray(j.entries) ? j.entries.slice(0, 20000) : [];

  const db = await getDb();
  const col = db.collection("entries");
  const have = new Set((await col.find({ userEmail: email }, { projection: { _id: 1 } }).toArray()).map((d) => d._id.toString()));
  const docs: Document[] = [];
  let skipped = 0;
  for (const raw of list) {
    const input = parseInput(raw);
    const r = (raw ?? {}) as Record<string, unknown>;
    const id = typeof r.id === "string" && /^[0-9a-f]{24}$/.test(r.id) ? r.id : null;
    const deletedAt = typeof r.deletedAt === "string" && !Number.isNaN(Date.parse(r.deletedAt)) ? new Date(r.deletedAt) : null;
    if (!input || (id && have.has(id)) || (deletedAt && Date.now() - deletedAt.getTime() > THIRTY_DAYS)) { skipped++; continue; }
    const fileId = typeof r.driveFileId === "string" && /^[\w-]{10,100}$/.test(r.driveFileId) ? r.driveFileId : "";
    const url = typeof r.driveUrl === "string" && /^https:\/\/(drive|docs)\.google\.com\//.test(r.driveUrl) ? r.driveUrl.slice(0, 300) : "";
    docs.push({
      _id: id ? new ObjectId(id) : new ObjectId(), ...input, userEmail: email, paid: r.paid === true, deletedAt,
      sync: fileId ? "synced" : "pending", syncError: "", ...(fileId ? { driveFileId: fileId, driveUrl: url } : {}),
      createdAt: new Date(), updatedAt: new Date(),
    });
  }
  if (docs.length) await col.insertMany(docs);

  // Groups (only the ones that are missing)
  const profiles = db.collection<Profile>("profiles");
  const known = new Set(((await profiles.findOne({ userEmail: email }))?.groups ?? []).map((g) => g.key));
  const groups = (Array.isArray(j.groups) ? j.groups : []).flatMap((g) => {
    const o = (g ?? {}) as { key?: unknown; group?: unknown };
    const key = typeof o.key === "string" ? norm(o.key).slice(0, 60) : "";
    return key && !known.has(key) && typeof o.group === "string" && GROUPS.includes(o.group) ? [{ key, group: o.group }] : [];
  });
  if (groups.length) await profiles.updateOne({ userEmail: email }, { $push: { groups: { $each: groups } } }, { upsert: true });

  return { added: docs.length, skipped };
}
