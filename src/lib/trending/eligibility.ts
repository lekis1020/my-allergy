import { classifyPaperTopics } from "@/lib/utils/topic-tags";
import type { PaperWithJournal } from "@/types/filters";

/** Keep the historical keyword-based candidate rule used by weekly trending.
 * Display tags come from stored paper data and can differ from this decision.
 */
export function isTrendingCandidate(paper: PaperWithJournal): boolean {
  return classifyPaperTopics({
    title: paper.title,
    abstract: paper.abstract,
    keywords: paper.keywords,
    meshTerms: paper.mesh_terms,
  }).some((tag) => tag !== "others");
}
