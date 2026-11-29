import type { TopicTag } from "@/types/filters";

/** Topic tags Jev classifies. Mirrors TopicTag minus the keyword fallback bucket. */
export const CLASSIFIABLE_TOPICS = [
  "asthma",
  "rhinitis",
  "urticaria",
  "angioedema",
  "anaphylaxis",
  "atopic_dermatitis",
  "drug_allergy",
  "eosinophilic_disorders",
  "immunodeficiency",
  "food_allergy",
  "allergen_immunotherapy",
] as const satisfies ReadonlyArray<Exclude<TopicTag, "others">>;

export type ClassifiableTopic = (typeof CLASSIFIABLE_TOPICS)[number];

export type TopicScores = Record<ClassifiableTopic, number>;

export interface TopicJudgment {
  scores: TopicScores;
  model: string;
}

export interface TopicInput {
  pmid: string;
  title: string;
  abstract: string | null;
  keywords: string[];
  meshTerms: string[];
}

export type TopicClassifier = (paper: TopicInput) => Promise<TopicJudgment>;

/** Same recall-favoring cut as the relevance gate. Tune per topic after backfill. */
export const TOPIC_THRESHOLD = 0.3;

/** Match the keyword classifier's multi-label cap (see classifyPaperTopics). */
export const MAX_TOPIC_TAGS = 3;

/**
 * Multi-label: every topic at or above the threshold, highest score first,
 * capped at MAX_TOPIC_TAGS. No hit → `others`.
 */
export function tagsFromScores(scores: TopicScores): TopicTag[] {
  const selected = CLASSIFIABLE_TOPICS.filter((topic) => scores[topic] >= TOPIC_THRESHOLD)
    .sort((a, b) => scores[b] - scores[a] || a.localeCompare(b))
    .slice(0, MAX_TOPIC_TAGS);

  return selected.length > 0 ? selected : ["others"];
}
