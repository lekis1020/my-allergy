import { describe, expect, it, vi } from "vitest";
import { verdictFor } from "../decision";
import { JEV_MODEL, createJevJudge, getRelevanceJudge } from "../jev";
import { inScope } from "./fixtures";

const docsResponse = {
  model: "jev-1.14.0",
  answers: {
    allergy: { type: "noul", noul: 0.04 },
    clinical_immunology: { type: "noul", noul: 0.08 },
  },
  usage: { input_tokens: 600, output_tokens: 20 },
};

function fakeFetch(status: number, body: unknown) {
  return vi.fn<typeof fetch>(
    async () =>
      new Response(typeof body === "string" ? body : JSON.stringify(body), { status })
  );
}

describe("createJevJudge", () => {
  it("posts the paper content and both noul questions to Jev", async () => {
    const fetchImpl = fakeFetch(200, docsResponse);

    await createJevJudge("test-key", fetchImpl)(inScope);

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("https://api.typesafe.ai/v1/systemone");
    expect(init?.method).toBe("POST");
    expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer test-key");

    const body = JSON.parse(String(init?.body));
    expect(body.model).toBe(JEV_MODEL);
    expect(body.state).toEqual({
      title: inScope.title,
      abstract: inScope.abstract,
      keywords: inScope.keywords,
      mesh_terms: inScope.meshTerms,
    });
    expect(body.questions.allergy.type).toBe("noul");
    expect(body.questions.clinical_immunology.type).toBe("noul");
  });

  it("parses a docs-shaped response into scores and the reported model", async () => {
    const judge = createJevJudge("test-key", fakeFetch(200, docsResponse));

    await expect(judge(inScope)).resolves.toEqual({
      scores: { allergy: 0.04, clinicalImmunology: 0.08 },
      model: "jev-1.14.0",
    });
  });

  it("rejects when an answer is missing", async () => {
    const body = { ...docsResponse, answers: { allergy: docsResponse.answers.allergy } };
    const judge = createJevJudge("test-key", fakeFetch(200, body));

    await expect(judge(inScope)).rejects.toThrow();
  });

  it("rejects a noul outside [0, 1]", async () => {
    const body = {
      ...docsResponse,
      answers: { ...docsResponse.answers, allergy: { type: "noul", noul: 1.5 } },
    };
    const judge = createJevJudge("test-key", fakeFetch(200, body));

    await expect(judge(inScope)).rejects.toThrow();
  });

  it("rejects a 401 with the status and does not retry it", async () => {
    const fetchImpl = fakeFetch(401, "invalid api key");

    await expect(createJevJudge("bad-key", fetchImpl)(inScope)).rejects.toThrow("401");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

describe("getRelevanceJudge", () => {
  it("is off when TYPESAFE_API_KEY is unset", () => {
    expect(getRelevanceJudge({})).toBeNull();
  });

  it("is off when TYPESAFE_API_KEY is whitespace", () => {
    expect(getRelevanceJudge({ TYPESAFE_API_KEY: "   " })).toBeNull();
  });

  it("returns a judge when TYPESAFE_API_KEY is set", () => {
    expect(getRelevanceJudge({ TYPESAFE_API_KEY: "ts-key" })).toBeTypeOf("function");
  });
});

describe("verdictFor", () => {
  it("admits a paper scoring above the threshold", () => {
    expect(verdictFor({ allergy: 0.97, clinicalImmunology: 0.62 })).toBe("in_scope");
  });

  it("rejects a paper scoring below the threshold on both questions", () => {
    expect(verdictFor({ allergy: 0.04, clinicalImmunology: 0.08 })).toBe("out_of_scope");
  });

  it("admits a paper scoring exactly 0.3", () => {
    expect(verdictFor({ allergy: 0.3, clinicalImmunology: 0 })).toBe("in_scope");
  });

  it("admits on either question alone", () => {
    expect(verdictFor({ allergy: 0.05, clinicalImmunology: 0.9 })).toBe("in_scope");
    expect(verdictFor({ allergy: 0.9, clinicalImmunology: 0.05 })).toBe("in_scope");
  });

  it("rejects just under the threshold", () => {
    expect(verdictFor({ allergy: 0.29, clinicalImmunology: 0.29 })).toBe("out_of_scope");
  });
});
