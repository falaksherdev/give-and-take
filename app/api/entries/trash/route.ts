import { getDb } from "@/lib/mongodb";
import { requireEmail, unauthorized } from "@/lib/session";

// Removes everything in the trash for good. (Their PDFs are already in your Drive trash.)
export async function DELETE() {
  const email = await requireEmail();
  if (!email) return unauthorized();
  const r = await (await getDb()).collection("entries").deleteMany({ userEmail: email, deletedAt: { $ne: null } });
  return Response.json({ deleted: r.deletedCount });
}
