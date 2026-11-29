import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { inngest } from "@/lib/inngest/client";

/**
 * Manual trigger for the Jev topic-classification backfill (migration 00050).
 * Optional JSON body: `{ "journalSlug": "jaci" }` to limit the run.
 */
export async function POST(request: Request) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let journalSlug: string | undefined;
  try {
    const body = (await request.json()) as { journalSlug?: string };
    if (typeof body.journalSlug === "string" && body.journalSlug.trim()) {
      journalSlug = body.journalSlug.trim();
    }
  } catch {
    // Empty body is fine — classify the whole corpus.
  }

  await inngest.send({
    name: "topics/jev-backfill.requested",
    data: journalSlug ? { journalSlug } : {},
  });

  return NextResponse.json({ ok: true, dispatched: true, journalSlug: journalSlug ?? null }, { status: 202 });
}
