import { withRetry } from "@/lib/utils/retry";
import type { RelevanceJudge, RelevanceJudgment } from "./decision";

// Pinned: ADMIT_THRESHOLD is tuned against this model version.
export const JEV_MODEL = "jev-1.14.0";

const JEV_URL = "https://api.typesafe.ai/v1/systemone";
const REQUEST_TIMEOUT_MS = 20_000;

export const RELEVANCE_QUESTIONS = {
  allergy: {
    type: "noul",
    instructions:
      "Is the paper's main subject an allergic or hypersensitivity disease, or the IgE, type 2, mast cell, or eosinophil biology behind one?",
    criteria: {
      true: "The main subject is, for example, asthma, allergic rhinitis, chronic rhinosinusitis with nasal polyps, atopic dermatitis, food allergy, drug allergy or severe cutaneous drug reactions, anaphylaxis, urticaria, angioedema, allergic contact dermatitis, eosinophilic esophagitis or another eosinophilic disorder, a mast cell disorder, allergens, or allergen immunotherapy.",
      false:
        "Allergy and hypersensitivity are absent or mentioned only in passing; the main subject belongs to another field.",
    },
  },
  clinical_immunology: {
    type: "noul",
    instructions:
      "Is the paper's main subject a disorder of the immune system that an allergist-immunologist diagnoses or treats?",
    criteria: {
      true: "The main subject is, for example, an inborn error of immunity or another immunodeficiency, immune dysregulation, hereditary angioedema or another complement disorder, immunoglobulin replacement, vaccine responses in immunodeficient patients, or immunomodulatory therapy for allergic or immunodeficiency disease.",
      false:
        "The main subject belongs to another specialty, such as endocrinology, rheumatology or organ-specific autoimmunity, transplantation, oncology, hematology, or infectious disease without an immunodeficiency focus.",
    },
  },
} as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseNoul(answers: Record<string, unknown>, question: keyof typeof RELEVANCE_QUESTIONS): number {
  const answer = answers[question];
  const noul = isRecord(answer) ? answer.noul : undefined;
  if (typeof noul !== "number" || !Number.isFinite(noul) || noul < 0 || noul > 1) {
    throw new Error(`Jev response has no valid noul for "${question}"`);
  }
  return noul;
}

function parseJudgment(body: unknown): RelevanceJudgment {
  if (!isRecord(body) || typeof body.model !== "string" || !isRecord(body.answers)) {
    throw new Error("Jev response is missing model or answers");
  }
  return {
    scores: {
      allergy: parseNoul(body.answers, "allergy"),
      clinicalImmunology: parseNoul(body.answers, "clinical_immunology"),
    },
    model: body.model,
  };
}

export function createJevJudge(apiKey: string, fetchImpl: typeof fetch = fetch): RelevanceJudge {
  return async (paper) => {
    const body = JSON.stringify({
      model: JEV_MODEL,
      state: {
        title: paper.title,
        abstract: paper.abstract,
        keywords: paper.keywords,
        mesh_terms: paper.meshTerms,
      },
      questions: RELEVANCE_QUESTIONS,
    });

    const response = await withRetry(
      () =>
        fetchImpl(JEV_URL, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          body,
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        }),
      { maxAttempts: 4, baseDelayMs: 1000 }
    );

    if (!response.ok) {
      throw new Error(`Jev API error for PMID ${paper.pmid}: ${response.status} ${await response.text()}`);
    }

    return parseJudgment(await response.json());
  };
}

export function getRelevanceJudge(
  env: Record<string, string | undefined> = process.env
): RelevanceJudge | null {
  const apiKey = env.TYPESAFE_API_KEY?.trim();
  return apiKey ? createJevJudge(apiKey) : null;
}
