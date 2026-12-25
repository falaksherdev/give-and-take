import { getDb } from "@/lib/mongodb";
import { badRequest, requireEmail, unauthorized } from "@/lib/session";
import { toEntry } from "@/lib/entries";
import { buildRangeStatement } from "@/lib/pdf";
import { rangeSummary, toRows, today } from "@/lib/utils";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

// One statement PDF for everyone between two dates. Made when you ask and never saved.
export async function GET(req: Request) {
  const email = await requireEmail();
  if (!email) return unauthorized();
  const q = new URL(req.url).searchParams;
  const from = q.get("from") ?? "";
  const to = q.get("to") ?? "";
  const asof = q.get("asof") ?? "";
  if (!DATE.test(from) || !DATE.test(to) || from > to) return badRequest();
  const docs = await (await getDb())
    .collection("entries")
    .find({ userEmail: email, deletedAt: null })
    .toArray();
  const prepared = DATE.test(asof) ? asof : today();
  const summary = rangeSummary(toRows(docs.map(toEntry)), from, to, prepared);
  const pdf = await buildRangeStatement(
    from,
    to,
    summary,
    q.get("details") !== "0",
    prepared,
  );
  return new Response(
    new Blob([new Uint8Array(pdf)], { type: "application/pdf" }),
    {
      headers: {
        "Content-Disposition": `attachment; filename="statement_${from}_to_${to}.pdf"`,
      },
    },
  );
}
