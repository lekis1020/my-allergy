import { NonRetriableError } from "inngest";
import { inngest } from "./client";
import { decideRelevance } from "@/lib/relevance/gate";
import { getRelevanceJudge } from "@/lib/relevance/jev";
import { createServiceClient } from "@/lib/supabase/server";

/**
 * Judges papers stored before the relevance gate existed. An out_of_scope
 * verdict hides the row through the papers RLS policy (migration 00049).
 * Safe to rerun: decideRelevance skips PMIDs that already have a verdict.
 *
 * Trigger event: `relevance/backfill.requested` with optional
 * `data.journalSlug` to limit the run to one journal.
 */
const PAGE_SIZE = 200;

export const backfillRelevanceFn = inngest.createFunction(
  { id: "backfill-relevance", retries: 2, concurrency: { limit: 1 } },
  { event: "relevance/backfill.requested" },
  async ({ event, step }) => {
    const judge = getRelevanceJudge();
    if (!judge) {
      throw new NonRetriableError("TYPESAFE_API_KEY is not set");
    }

    const { journalSlug } = event.data as { journalSlug?: string };
    const supabase = createServiceClient();

    const journalId = journalSlug
      ? await step.run("resolve-journal-id", async () => {
          const { data } = await supabase
            .from("journals")
            .select("id")
            .eq("slug", journalSlug)
            .single();
          if (!data) {
            throw new Error(`Journal ${journalSlug} not found in database`);
          }
          return data.id as string;
        })
      : null;

    let cursor: string | null = null;
    let totalScanned = 0;
    let totalOutOfScope = 0;

    for (let page = 0; ; page++) {
      const { lastId, scanned, outOfScope } = await step.run(`judge-page-${page}`, async () => {
        let query = supabase
          .from("papers")
          .select("id, pmid, title, abstract, keywords, mesh_terms")
          .not("abstract", "is", null);
        if (journalId) query = query.eq("journal_id", journalId);
        if (cursor) query = query.gt("id", cursor);

        const { data, error } = await query.order("id", { ascending: true }).limit(PAGE_SIZE);
        if (error) throw new Error(`load papers page ${page}: ${error.message}`);

        const rows = data ?? [];
        const verdicts = await decideRelevance(
          supabase,
          rows.map((row) => ({
            pmid: row.pmid,
            title: row.title,
            abstract: row.abstract,
            keywords: row.keywords ?? [],
            meshTerms: row.mesh_terms ?? [],
          })),
          judge
        );

        return {
          lastId: rows.at(-1)?.id ?? cursor,
          scanned: rows.length,
          outOfScope: [...verdicts.values()].filter((verdict) => verdict === "out_of_scope").length,
        };
      });

      totalScanned += scanned;
      totalOutOfScope += outOfScope;
      if (scanned < PAGE_SIZE) break;
      cursor = lastId;
    }

    console.log(`[Inngest][Relevance] Backfill ${journalSlug ?? "all journals"}: ${totalScanned} scanned, ${totalOutOfScope} out of scope`);

    return { journalSlug: journalSlug ?? null, scanned: totalScanned, outOfScope: totalOutOfScope };
  }
);
