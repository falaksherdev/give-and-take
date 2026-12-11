import { requireEmail, unauthorized } from "@/lib/session";
import { saveBackup } from "@/lib/backup";

// Saves a full backup file to Google Drive.
export async function POST() {
  const email = await requireEmail();
  if (!email) return unauthorized();
  try {
    return Response.json({ savedAt: await saveBackup(email) });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Backup failed" }, { status: 502 });
  }
}
