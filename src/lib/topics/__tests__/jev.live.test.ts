import { describe, expect, it } from "vitest";
import { inScope, outOfScope } from "@/lib/relevance/__tests__/fixtures";
import { tagsFromScores } from "../decision";
import { getTopicClassifier } from "../jev";

describe.skipIf(!process.env.TYPESAFE_API_KEY)("Jev topic classifier (live)", () => {
  it(
    "tags the food-allergy BAT review and leaves the hypothyroidism review as others",
    async () => {
      const classifier = getTopicClassifier();
      if (!classifier) throw new Error("TYPESAFE_API_KEY is blank");

      const foodJudgment = await classifier(inScope);
      const foodTags = tagsFromScores(foodJudgment.scores);
      console.log(`[Jev topic live] PMID ${inScope.pmid}:`, {
        tags: foodTags,
        scores: foodJudgment.scores,
        model: foodJudgment.model,
      });

      const hypoJudgment = await classifier(outOfScope);
      const hypoTags = tagsFromScores(hypoJudgment.scores);
      console.log(`[Jev topic live] PMID ${outOfScope.pmid}:`, {
        tags: hypoTags,
        scores: hypoJudgment.scores,
        model: hypoJudgment.model,
      });

      expect(foodTags).toContain("food_allergy");
      expect(hypoTags).toEqual(["others"]);
    },
    90_000
  );
});
