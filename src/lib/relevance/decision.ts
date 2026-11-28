export type RelevanceVerdict = "in_scope" | "out_of_scope";

export interface RelevanceScores {
  allergy: number;
  clinicalImmunology: number;
}

export interface RelevanceJudgment {
  scores: RelevanceScores;
  model: string;
}

export interface RelevanceInput {
  pmid: string;
  title: string;
  abstract: string | null;
  keywords: string[];
  meshTerms: string[];
}

export type RelevanceJudge = (paper: RelevanceInput) => Promise<RelevanceJudgment>;

export const ADMIT_THRESHOLD = 0.3;

export function verdictFor(scores: RelevanceScores): RelevanceVerdict {
  return Math.max(scores.allergy, scores.clinicalImmunology) >= ADMIT_THRESHOLD
    ? "in_scope"
    : "out_of_scope";
}
