import { withRetry } from "@/lib/utils/retry";
import { JEV_MODEL } from "@/lib/relevance/jev";
import {
  CLASSIFIABLE_TOPICS,
  type ClassifiableTopic,
  type TopicClassifier,
  type TopicJudgment,
  type TopicScores,
} from "./decision";

const JEV_URL = "https://api.typesafe.ai/v1/systemone";
const REQUEST_TIMEOUT_MS = 20_000;

type NoulQuestion = {
  type: "noul";
  instructions: string;
  criteria: { true: string; false: string };
};

/**
 * One independent yes/no question per feed topic. Criteria are scoped to the
 * disease as a main subject so a passing mention does not fire the tag.
 */
export const TOPIC_QUESTIONS: Record<ClassifiableTopic, NoulQuestion> = {
  asthma: {
    type: "noul",
    instructions: "Is the paper's main subject asthma or airway hyperresponsiveness?",
    criteria: {
      true: "The main subject is asthma (any phenotype), wheeze as an asthma outcome, bronchial/airway hyperresponsiveness, or asthma-directed biologics or controller therapy.",
      false: "Asthma is absent or mentioned only in passing; the main subject is another disease or a general immunology topic.",
    },
  },
  rhinitis: {
    type: "noul",
    instructions: "Is the paper's main subject allergic rhinitis or related nasal allergic disease?",
    criteria: {
      true: "The main subject is allergic rhinitis, hay fever, rhinoconjunctivitis, chronic rhinosinusitis with nasal polyps when framed as allergic airway disease, or allergen immunotherapy specifically for rhinitis.",
      false: "Rhinitis/nasal allergy is absent or incidental; the main subject is another disease.",
    },
  },
  urticaria: {
    type: "noul",
    instructions: "Is the paper's main subject urticaria or a closely related mast-cell skin presentation?",
    criteria: {
      true: "The main subject is chronic spontaneous or inducible urticaria, acute urticaria, urticaria pigmentosa, or mast-cell activation presenting primarily as urticaria.",
      false: "Urticaria is absent or incidental; angioedema without hives, atopic dermatitis, or another disease is the main subject.",
    },
  },
  angioedema: {
    type: "noul",
    instructions: "Is the paper's main subject angioedema (histaminergic or bradykinin-mediated)?",
    criteria: {
      true: "The main subject is hereditary, acquired, ACE-inhibitor, idiopathic, or other angioedema, C1-INH deficiency, or angioedema-specific therapies (lanadelumab, icatibant, berotralstat, and related agents).",
      false: "Angioedema is absent or incidental; the main subject is urticaria alone or another disease.",
    },
  },
  anaphylaxis: {
    type: "noul",
    instructions: "Is the paper's main subject anaphylaxis or its emergency management?",
    criteria: {
      true: "The main subject is anaphylaxis (food, drug, venom, exercise, idiopathic), biphasic reactions, epinephrine auto-injectors, or risk stratification for anaphylaxis.",
      false: "Anaphylaxis is absent or incidental; the main subject is a chronic allergic disease without anaphylaxis as the focus.",
    },
  },
  atopic_dermatitis: {
    type: "noul",
    instructions: "Is the paper's main subject atopic dermatitis / atopic eczema?",
    criteria: {
      true: "The main subject is atopic dermatitis or atopic eczema, including AD biologics/JAK inhibitors, skin-barrier biology in AD, or the atopic march when AD is central.",
      false: "AD/eczema is absent or incidental; contact dermatitis alone or another disease is the main subject.",
    },
  },
  drug_allergy: {
    type: "noul",
    instructions: "Is the paper's main subject drug allergy or drug hypersensitivity?",
    criteria: {
      true: "The main subject is drug allergy/hypersensitivity, antibiotic or NSAID reactions, DRESS/SJS/TEN, delabeling, or drug desensitization.",
      false: "Drug allergy is absent or incidental; the drug is studied for efficacy in another disease without hypersensitivity as the focus.",
    },
  },
  eosinophilic_disorders: {
    type: "noul",
    instructions: "Is the paper's main subject an eosinophilic disorder beyond routine allergic asthma?",
    criteria: {
      true: "The main subject is eosinophilic esophagitis or gastroenteritis, hypereosinophilic syndrome, EGPA/Churg-Strauss, or eosinophil-driven disease as the primary focus.",
      false: "Eosinophils appear only as a biomarker in ordinary asthma or another allergy without an eosinophilic disorder as the main subject.",
    },
  },
  immunodeficiency: {
    type: "noul",
    instructions: "Is the paper's main subject immunodeficiency or inborn errors of immunity?",
    criteria: {
      true: "The main subject is primary immunodeficiency, IEI, CVID, SCID, IgA deficiency, immunoglobulin replacement, or newborn screening for immunodeficiency.",
      false: "Immunodeficiency is absent or incidental; the main subject is allergy, autoimmunity, basic immunology without IEI, or infection without an IEI focus.",
    },
  },
  immunology: {
    type: "noul",
    instructions:
      "Is the paper's main subject basic or general immunology (immune mechanisms) rather than a specific allergic or immunodeficiency disease?",
    criteria: {
      true: "The main subject is foundational immunology — for example innate or adaptive immunity, T/B cell biology, antigen presentation, cytokines or chemokine networks, complement as a general pathway, mucosal immunity, immune tolerance mechanisms, or systems immunology — without a clinical disease silo as the primary focus.",
      false:
        "The main subject is a disease topic (asthma, rhinitis, urticaria, angioedema, anaphylaxis, atopic dermatitis, drug allergy, eosinophilic disease, food allergy, allergen immunotherapy) or clinical immunodeficiency/IEI, or the paper is outside immunology entirely.",
    },
  },
  food_allergy: {
    type: "noul",
    instructions: "Is the paper's main subject IgE-mediated or non-IgE food allergy?",
    criteria: {
      true: "The main subject is food allergy (peanut, milk, egg, etc.), oral immunotherapy for food, FPIES, or food-induced anaphylaxis as the clinical focus.",
      false: "Food allergy is absent or incidental; the main subject is another allergic or gastrointestinal disease.",
    },
  },
  allergen_immunotherapy: {
    type: "noul",
    instructions: "Is the paper's main subject allergen immunotherapy (AIT)?",
    criteria: {
      true: "The main subject is allergen-specific immunotherapy — SCIT, SLIT, venom immunotherapy, or AIT for pollen, mite, or pet allergens — not oncology immunotherapy.",
      false: "AIT is absent or incidental; bare 'immunotherapy' means biologics, checkpoint inhibitors, or another non-allergen modality.",
    },
  },
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseNoul(answers: Record<string, unknown>, topic: ClassifiableTopic): number {
  const answer = answers[topic];
  const noul = isRecord(answer) ? answer.noul : undefined;
  if (typeof noul !== "number" || !Number.isFinite(noul) || noul < 0 || noul > 1) {
    throw new Error(`Jev response has no valid noul for "${topic}"`);
  }
  return noul;
}

function parseJudgment(body: unknown): TopicJudgment {
  if (!isRecord(body) || typeof body.model !== "string" || !isRecord(body.answers)) {
    throw new Error("Jev topic response is missing model or answers");
  }
  const scores = {} as TopicScores;
  for (const topic of CLASSIFIABLE_TOPICS) {
    scores[topic] = parseNoul(body.answers, topic);
  }
  return { scores, model: body.model };
}

export function createJevTopicClassifier(
  apiKey: string,
  fetchImpl: typeof fetch = fetch
): TopicClassifier {
  return async (paper) => {
    const body = JSON.stringify({
      model: JEV_MODEL,
      state: {
        title: paper.title,
        abstract: paper.abstract,
        keywords: paper.keywords,
        mesh_terms: paper.meshTerms,
      },
      questions: TOPIC_QUESTIONS,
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
      throw new Error(
        `Jev topic API error for PMID ${paper.pmid}: ${response.status} ${await response.text()}`
      );
    }

    return parseJudgment(await response.json());
  };
}

export function getTopicClassifier(
  env: Record<string, string | undefined> = process.env
): TopicClassifier | null {
  const apiKey = env.TYPESAFE_API_KEY?.trim();
  return apiKey ? createJevTopicClassifier(apiKey) : null;
}
