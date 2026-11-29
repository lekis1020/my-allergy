import { describe, expect, it } from "vitest";
import {
  CLASSIFIABLE_TOPICS,
  MAX_TOPIC_TAGS,
  TOPIC_THRESHOLD,
  preferDiseaseOverImmunology,
  tagsFromScores,
  type TopicScores,
} from "../decision";

function scores(partial: Partial<TopicScores>): TopicScores {
  const base = Object.fromEntries(CLASSIFIABLE_TOPICS.map((t) => [t, 0])) as TopicScores;
  return { ...base, ...partial };
}

describe("tagsFromScores", () => {
  it("returns others when every topic is below the threshold", () => {
    expect(tagsFromScores(scores({ asthma: TOPIC_THRESHOLD - 0.01 }))).toEqual(["others"]);
  });

  it("includes a topic exactly at the threshold", () => {
    expect(tagsFromScores(scores({ food_allergy: TOPIC_THRESHOLD }))).toEqual(["food_allergy"]);
  });

  it("is multi-label and sorts by score descending", () => {
    expect(
      tagsFromScores(
        scores({
          food_allergy: 0.9,
          anaphylaxis: 0.7,
          asthma: 0.4,
        })
      )
    ).toEqual(["food_allergy", "anaphylaxis", "asthma"]);
  });

  it(`caps at ${MAX_TOPIC_TAGS} tags`, () => {
    const tags = tagsFromScores(
      scores({
        food_allergy: 0.95,
        anaphylaxis: 0.9,
        asthma: 0.85,
        rhinitis: 0.8,
      })
    );
    expect(tags).toHaveLength(MAX_TOPIC_TAGS);
    expect(tags).toEqual(["food_allergy", "anaphylaxis", "asthma"]);
  });

  it("keeps immunology when it is the only topic above threshold", () => {
    expect(tagsFromScores(scores({ immunology: 0.8 }))).toEqual(["immunology"]);
  });

  it("drops immunology when a disease topic also fires", () => {
    expect(
      tagsFromScores(
        scores({
          immunology: 0.95,
          asthma: 0.7,
        })
      )
    ).toEqual(["asthma"]);
  });

  it("drops immunology when immunodeficiency fires", () => {
    expect(
      tagsFromScores(
        scores({
          immunology: 0.9,
          immunodeficiency: 0.85,
        })
      )
    ).toEqual(["immunodeficiency"]);
  });
});

describe("preferDiseaseOverImmunology", () => {
  it("leaves immunology alone when no disease tag is present", () => {
    expect(preferDiseaseOverImmunology(["immunology"])).toEqual(["immunology"]);
  });

  it("removes immunology alongside disease tags", () => {
    expect(preferDiseaseOverImmunology(["immunology", "food_allergy", "anaphylaxis"])).toEqual([
      "food_allergy",
      "anaphylaxis",
    ]);
  });
});

describe("CLASSIFIABLE_TOPICS", () => {
  it("includes immunology", () => {
    expect(CLASSIFIABLE_TOPICS).toContain("immunology");
  });
});
