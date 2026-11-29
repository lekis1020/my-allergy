import { describe, expect, it, vi } from "vitest";
import { JEV_MODEL } from "@/lib/relevance/jev";
import { inScope } from "@/lib/relevance/__tests__/fixtures";
import { CLASSIFIABLE_TOPICS } from "../decision";
import { TOPIC_QUESTIONS, createJevTopicClassifier, getTopicClassifier } from "../jev";

const docsResponse = {
  model: "jev-1.14.0",
  answers: Object.fromEntries(
    CLASSIFIABLE_TOPICS.map((topic) => [
      topic,
      { type: "noul", noul: topic === "food_allergy" ? 0.92 : topic === "anaphylaxis" ? 0.55 : 0.05 },
    ])
  ),
  usage: { input_tokens: 900, output_tokens: 40 },
};

function fakeFetch(status: number, body: unknown) {
  return vi.fn<typeof fetch>(
    async () =>
      new Response(typeof body === "string" ? body : JSON.stringify(body), { status })
  );
}

describe("createJevTopicClassifier", () => {
  it("posts one noul question per classifiable topic", async () => {
    const fetchImpl = fakeFetch(200, docsResponse);

    await createJevTopicClassifier("test-key", fetchImpl)(inScope);

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("https://api.typesafe.ai/v1/systemone");
    expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer test-key");

    const body = JSON.parse(String(init?.body));
    expect(body.model).toBe(JEV_MODEL);
    expect(body.state).toEqual({
      title: inScope.title,
      abstract: inScope.abstract,
      keywords: inScope.keywords,
      mesh_terms: inScope.meshTerms,
    });
    expect(Object.keys(body.questions).sort()).toEqual([...CLASSIFIABLE_TOPICS].sort());
    for (const topic of CLASSIFIABLE_TOPICS) {
      expect(body.questions[topic]).toEqual(TOPIC_QUESTIONS[topic]);
    }
    expect(body.questions.immunology.type).toBe("noul");
    expect(body.questions.immunology.criteria.true).toMatch(/foundational immunology/i);
    expect(body.questions.immunology.criteria.false).toMatch(/immunodeficiency\/IEI/i);
  });

  it("parses every topic noul into scores", async () => {
    const judge = createJevTopicClassifier("test-key", fakeFetch(200, docsResponse));

    await expect(judge(inScope)).resolves.toEqual({
      scores: expect.objectContaining({ food_allergy: 0.92, anaphylaxis: 0.55, asthma: 0.05 }),
      model: "jev-1.14.0",
    });
  });

  it("rejects when a topic answer is missing", async () => {
    const answers = { ...docsResponse.answers };
    delete answers.asthma;
    const judge = createJevTopicClassifier("test-key", fakeFetch(200, { ...docsResponse, answers }));

    await expect(judge(inScope)).rejects.toThrow(/asthma/);
  });

  it("rejects a 401 without retrying", async () => {
    const fetchImpl = fakeFetch(401, "invalid api key");

    await expect(createJevTopicClassifier("bad-key", fetchImpl)(inScope)).rejects.toThrow("401");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

describe("getTopicClassifier", () => {
  it("is off when TYPESAFE_API_KEY is unset", () => {
    expect(getTopicClassifier({})).toBeNull();
  });

  it("returns a classifier when TYPESAFE_API_KEY is set", () => {
    expect(getTopicClassifier({ TYPESAFE_API_KEY: "ts-key" })).toBeTypeOf("function");
  });
});
