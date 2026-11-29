import { NonRetriableError } from "inngest";
import { inngest } from "./client";
import { decideTopics } from "@/lib/topics/classify";
import { getTopicClassifier } from "@/lib/topics/jev";
import { createServiceClient } from "@/lib/supabase/server";

/**
 * Classifies papers that predate Jev topic tagging. Writes `paper_topics` and
 * updates `papers.topic_tags`. Safe to rerun: decideTopics skips PMIDs that
 * already have a paper_topics row.
 *
 * Trigger event: `topics/jev-backfill.requested` with optional
 * `data.journalSlug` to limit the run to one journal.
 *
 * Page size is smaller than the relevance backfill because each judgment asks
 * 12 noul questions (one per topic, including immunology) rather than 2.
 */
const PAGE_SIZE = 100;

export const backfillJevTopicsFn = inngest.createFunction(
  { id: "backfill-jev-topics", retries: 2, concurrency: { limit: 1 } },
  { event: "topics/jev-backfill.requested" },
  async ({ event, step }) => {
    const classifier = getTopicClassifier();
    if (!classifier) {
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
    let totalClassified = 0;

    for (let page = 0; ; page++) {
      const { lastId, scanned, classified } = await step.run(`classify-page-${page}`, async () => {
        let query = supabase
          .from("papers")
          .select("id, pmid, title, abstract, keywords, mesh_terms, topic_tags")
          .not("abstract", "is", null);
        if (journalId) query = query.eq("journal_id", journalId);
        if (cursor) query = query.gt("id", cursor);

        const { data, error } = await query.order("id", { ascending: true }).limit(PAGE_SIZE);
        if (error) throw new Error(`load papers page ${page}: ${error.message}`);

        const rows = data ?? [];
        const tagsByPmid = await decideTopics(
          supabase,
          rows.map((row) => ({
            pmid: row.pmid,
            title: row.title,
            abstract: row.abstract,
            keywords: row.keywords ?? [],
            meshTerms: row.mesh_terms ?? [],
          })),
          classifier
        );

        let classified = 0;
        for (const row of rows) {
          const tags = tagsByPmid.get(row.pmid);
          if (!tags) continue;
          const existing = (row.topic_tags as string[] | null) ?? [];
          if (existing.length === tags.length && existing.every((t, i) => t === tags[i])) {
            continue;
          }
          const { error: upErr } = await supabase
            .from("papers")
            .update({ topic_tags: tags })
            .eq("pmid", row.pmid);
          if (!upErr) classified += 1;
        }

        return {
          lastId: rows.at(-1)?.id ?? cursor,
          scanned: rows.length,
          classified,
        };
      });

      totalScanned += scanned;
      totalClassified += classified;
      if (scanned < PAGE_SIZE) break;
      cursor = lastId;
    }

    console.log(
      `[Inngest][Topics] Jev backfill ${journalSlug ?? "all journals"}: ${totalScanned} scanned, ${totalClassified} topic_tags updated`
    );

    return {
      journalSlug: journalSlug ?? null,
      scanned: totalScanned,
      classified: totalClassified,
    };
  }
);
