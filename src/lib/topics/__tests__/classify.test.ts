import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { inScope } from "@/lib/relevance/__tests__/fixtures";
import { CLASSIFIABLE_TOPICS, type TopicClassifier, type TopicScores } from "../decision";
import { decideTopics } from "../classify";

const MODEL = "jev-1.14.0";

function zeroScores(partial: Partial<TopicScores> = {}): TopicScores {
  return {
    ...(Object.fromEntries(CLASSIFIABLE_TOPICS.map((t) => [t, 0])) as TopicScores),
    ...partial,
  };
}

function fakeSupabase(opts: {
  stored?: Record<string, string[]>;
  lookupError?: boolean;
  upsertError?: boolean;
} = {}) {
  const upserts: Record<string, unknown>[] = [];

  const client = {
    from(table: string) {
      return {
        select: () => ({
          in: async () => {
            if (table !== "paper_topics") {
              return { data: [], error: null };
            }
            if (opts.lookupError) {
              return { data: null, error: { message: "relation does not exist" } };
            }
            const stored = opts.stored ?? {};
            return {
              data: Object.entries(stored).map(([pmid, tags]) => ({ pmid, tags })),
              error: null,
            };
          },
        }),
        upsert: async (rows: Record<string, unknown>[]) => {
          upserts.push(...rows);
          return opts.upsertError
            ? { error: { message: "upsert failed" } }
            : { error: null };
        },
      };
    },
  };

  return {
    client: client as unknown as SupabaseClient,
    upserts,
  };
}

describe("decideTopics", () => {
  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns stored tags without calling the classifier", async () => {
    const db = fakeSupabase({ stored: { [inScope.pmid]: ["food_allergy"] } });
    const classifier = vi.fn<TopicClassifier>();

    const tags = await decideTopics(db.client, [inScope], classifier);

    expect(classifier).not.toHaveBeenCalled();
    expect(tags.get(inScope.pmid)).toEqual(["food_allergy"]);
    expect(db.upserts).toEqual([]);
  });

  it("judges unjudged papers, upserts scores, and returns derived tags", async () => {
    const db = fakeSupabase();
    const classifier = vi.fn<TopicClassifier>(async () => ({
      scores: zeroScores({ food_allergy: 0.9, anaphylaxis: 0.6 }),
      model: MODEL,
    }));

    const tags = await decideTopics(db.client, [inScope], classifier);

    expect(tags.get(inScope.pmid)).toEqual(["food_allergy", "anaphylaxis"]);
    expect(db.upserts).toHaveLength(1);
    expect(db.upserts[0]).toMatchObject({
      pmid: inScope.pmid,
      tags: ["food_allergy", "anaphylaxis"],
      model: MODEL,
    });
  });

  it("omits a paper when the classifier fails (fail-open to keywords)", async () => {
    const db = fakeSupabase();
    const classifier = vi.fn<TopicClassifier>(async () => {
      throw new Error("529 overloaded");
    });

    const tags = await decideTopics(db.client, [inScope], classifier);

    expect(tags.has(inScope.pmid)).toBe(false);
    expect(db.upserts).toEqual([]);
  });

  it("returns only stored tags when the classifier is null", async () => {
    const db = fakeSupabase({ stored: { [inScope.pmid]: ["asthma"] } });

    const tags = await decideTopics(db.client, [inScope], null);

    expect(tags.get(inScope.pmid)).toEqual(["asthma"]);
  });

  it("returns an empty map when paper_topics cannot be read", async () => {
    const db = fakeSupabase({ lookupError: true });
    const classifier = vi.fn<TopicClassifier>();

    const tags = await decideTopics(db.client, [inScope], classifier);

    expect(tags.size).toBe(0);
    expect(classifier).not.toHaveBeenCalled();
  });
});
