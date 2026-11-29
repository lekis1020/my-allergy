import type { SupabaseClient } from "@supabase/supabase-js";
import type { TopicTag } from "@/types/filters";
import {
  tagsFromScores,
  type TopicClassifier,
  type TopicInput,
  type TopicScores,
} from "./decision";

const CLASSIFIER_CONCURRENCY = 8;

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

interface StoredTopicRow {
  pmid: string;
  tags: string[];
}

/**
 * Returns Jev (or previously stored) topic tags for every paper that has them.
 * Missing map entries mean "use the keyword fallback" — lookup failed, the
 * classifier is off, or a single judgment failed (fail-open).
 *
 * Safe to call with a null classifier: returns only already-stored tags.
 */
export async function decideTopics(
  supabase: SupabaseClient,
  papers: TopicInput[],
  classifier: TopicClassifier | null
): Promise<Map<string, TopicTag[]>> {
  const tagsByPmid = new Map<string, TopicTag[]>();
  if (papers.length === 0) return tagsByPmid;

  const { data: storedRows, error: selectError } = await supabase
    .from("paper_topics")
    .select("pmid, tags")
    .in(
      "pmid",
      papers.map((p) => p.pmid)
    );

  if (selectError) {
    console.error("Topic tags lookup error:", selectError);
    return tagsByPmid;
  }

  for (const row of (storedRows ?? []) as StoredTopicRow[]) {
    if (!Array.isArray(row.tags) || row.tags.length === 0) continue;
    tagsByPmid.set(row.pmid, row.tags as TopicTag[]);
  }

  if (!classifier) return tagsByPmid;

  const unjudged = papers.filter((p) => !tagsByPmid.has(p.pmid));
  if (unjudged.length === 0) return tagsByPmid;

  const decisions = (
    await mapWithConcurrency(unjudged, CLASSIFIER_CONCURRENCY, async (paper) => {
      try {
        const { scores, model } = await classifier(paper);
        const tags = tagsFromScores(scores);
        return {
          pmid: paper.pmid,
          tags,
          scores: scores as unknown as Record<string, number>,
          model,
        };
      } catch (error) {
        console.warn(
          `[Topics] Classifier failed for PMID ${paper.pmid}; keeping keyword tags:`,
          error
        );
        return null;
      }
    })
  ).filter((decision) => decision !== null);

  if (decisions.length === 0) return tagsByPmid;

  const { error: upsertError } = await supabase
    .from("paper_topics")
    .upsert(decisions, { onConflict: "pmid" });

  if (upsertError) {
    console.error("Topic tags upsert error:", upsertError);
  }

  for (const decision of decisions) {
    tagsByPmid.set(decision.pmid, decision.tags);
  }
  return tagsByPmid;
}

/** Persist a judgment the caller already has (used by tests / overrides). */
export function rowFromJudgment(
  pmid: string,
  scores: TopicScores,
  model: string
): { pmid: string; tags: TopicTag[]; scores: TopicScores; model: string } {
  return { pmid, tags: tagsFromScores(scores), scores, model };
}
