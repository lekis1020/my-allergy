import { describe, expect, it } from "vitest";
import { verdictFor, type RelevanceVerdict } from "../decision";
import { getRelevanceJudge } from "../jev";
import { borderline, inScope, outOfScope } from "./fixtures";

describe.skipIf(!process.env.TYPESAFE_API_KEY)("Jev relevance judge (live)", () => {
  it(
    "rejects the hypothyroidism review and admits the basophil activation review",
    async () => {
      const judge = getRelevanceJudge();
      if (!judge) throw new Error("TYPESAFE_API_KEY is blank");

      const verdicts = new Map<string, RelevanceVerdict>();
      for (const paper of [outOfScope, inScope, borderline]) {
        const { scores, model } = await judge(paper);
        const verdict = verdictFor(scores);
        console.log(`[Jev live] PMID ${paper.pmid}:`, { scores, model, verdict });
        verdicts.set(paper.pmid, verdict);
      }

      expect(verdicts.get(outOfScope.pmid)).toBe("out_of_scope");
      expect(verdicts.get(inScope.pmid)).toBe("in_scope");
    },
    60_000
  );
});
