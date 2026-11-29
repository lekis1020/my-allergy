import { describe, expect, it } from "vitest";
import {
  CLASSIFIABLE_TOPICS,
  MAX_TOPIC_TAGS,
  TOPIC_THRESHOLD,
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
});
