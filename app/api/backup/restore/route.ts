import { requireEmail, unauthorized } from "@/lib/session";
import { restoreBackup } from "@/lib/backup";

// Adds back entries from the Drive backup file that are missing in the database.
export async function POST(req: Request) {
  const email = await requireEmail();
  if (!email) return unauthorized();
  const body = (await req.json().catch(() => null)) as { which?: unknown } | null;
  try {
    return Response.json(await restoreBackup(email, body?.which === "older" ? "older" : "main"));
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Restore failed" }, { status: 502 });
  }
}
