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
  "immunology",
  "food_allergy",
  "allergen_immunotherapy",
] as const satisfies ReadonlyArray<Exclude<TopicTag, "others">>;

export type ClassifiableTopic = (typeof CLASSIFIABLE_TOPICS)[number];

/**
 * Clinical / disease silos. When any of these fire at or above the threshold,
 * `immunology` is dropped so foundational immunology does not co-tag a
 * disease-focused paper (including IEI / immunodeficiency).
 */
export const DISEASE_TOPICS = [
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
] as const satisfies ReadonlyArray<Exclude<ClassifiableTopic, "immunology">>;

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

const DISEASE_TOPIC_SET = new Set<string>(DISEASE_TOPICS);

/**
 * If any disease silo is present, remove `immunology`. Shared by Jev
 * `tagsFromScores` and the keyword classifier so both paths agree.
 */
export function preferDiseaseOverImmunology(tags: TopicTag[]): TopicTag[] {
  const hasDisease = tags.some((tag) => DISEASE_TOPIC_SET.has(tag));
  if (!hasDisease) return tags;
  const without = tags.filter((tag) => tag !== "immunology");
  return without.length > 0 ? without : ["others"];
}

/**
 * Multi-label: every topic at or above the threshold, highest score first,
 * capped at MAX_TOPIC_TAGS. Disease tags win over `immunology` when both fire.
 * No hit → `others`.
 */
export function tagsFromScores(scores: TopicScores): TopicTag[] {
  const above = CLASSIFIABLE_TOPICS.filter((topic) => scores[topic] >= TOPIC_THRESHOLD);
  const preferred = preferDiseaseOverImmunology(above);
  const selected = preferred
    .filter((tag): tag is ClassifiableTopic => tag !== "others")
    .sort((a, b) => scores[b] - scores[a] || a.localeCompare(b))
    .slice(0, MAX_TOPIC_TAGS);

  return selected.length > 0 ? selected : ["others"];
}
