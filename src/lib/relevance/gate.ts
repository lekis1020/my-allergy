import type { SupabaseClient } from "@supabase/supabase-js";
import {
  verdictFor,
  type RelevanceInput,
  type RelevanceJudge,
  type RelevanceVerdict,
} from "./decision";

const JUDGE_CONCURRENCY = 8;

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

/**
 * Returns the verdict for every paper that has one: stored verdicts first,
 * then fresh Jev judgments, which are persisted. A paper missing from the map
 * has no verdict (lookup failed or the judge rejected) and should be admitted.
 */
export async function decideRelevance(
  supabase: SupabaseClient,
  papers: RelevanceInput[],
  judge: RelevanceJudge
): Promise<Map<string, RelevanceVerdict>> {
  const verdicts = new Map<string, RelevanceVerdict>();
  if (papers.length === 0) return verdicts;

  const { data: storedRows, error: selectError } = await supabase
    .from("paper_relevance")
    .select("pmid, verdict")
    .in("pmid", papers.map((p) => p.pmid));

  if (selectError) {
    console.error("Relevance verdict lookup error:", selectError);
    return verdicts;
  }

  for (const row of (storedRows ?? []) as { pmid: string; verdict: RelevanceVerdict }[]) {
    verdicts.set(row.pmid, row.verdict);
  }

  const unjudged = papers.filter((p) => !verdicts.has(p.pmid));
  const decisions = (
    await mapWithConcurrency(unjudged, JUDGE_CONCURRENCY, async (paper) => {
      try {
        const { scores, model } = await judge(paper);
        return {
          pmid: paper.pmid,
          verdict: verdictFor(scores),
          allergy_p: scores.allergy,
          clinical_immunology_p: scores.clinicalImmunology,
          model,
        };
      } catch (error) {
        console.warn(`[Relevance] Judge failed for PMID ${paper.pmid}; admitting unjudged:`, error);
        return null;
      }
    })
  ).filter((decision) => decision !== null);

  if (decisions.length === 0) return verdicts;

  const { error: upsertError } = await supabase
    .from("paper_relevance")
    .upsert(decisions, { onConflict: "pmid" });

  if (upsertError) {
    console.error("Relevance verdict upsert error:", upsertError);
  }

  for (const decision of decisions) {
    verdicts.set(decision.pmid, decision.verdict);
  }
  return verdicts;
}
