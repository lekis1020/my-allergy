import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { inScope } from "@/lib/relevance/__tests__/fixtures";
import {
  CLASSIFIABLE_TOPICS,
  type TopicClassifier,
  type TopicScores,
} from "@/lib/topics/decision";
import { storePapers } from "../store";

const MODEL = "jev-1.14.0";

function zeroScores(partial: Partial<TopicScores> = {}): TopicScores {
  return {
    ...(Object.fromEntries(CLASSIFIABLE_TOPICS.map((t) => [t, 0])) as TopicScores),
    ...partial,
  };
}

function fakeSupabase(opts: { topicLookupError?: boolean } = {}) {
  const upserts: { table: string; rows: Record<string, unknown>[] }[] = [];

  const client = {
    from(table: string) {
      return {
        select: () => ({
          in: async () => {
            if (table === "papers") return { data: [], error: null };
            if (table === "paper_topics") {
              if (opts.topicLookupError) {
                return { data: null, error: { message: "relation does not exist" } };
              }
              return { data: [], error: null };
            }
            return { data: [], error: null };
          },
        }),
        upsert: (rows: Record<string, unknown>[]) => {
          upserts.push({ table, rows });
          const result = { data: null, error: null };
          return {
            select: async () => ({
              data: rows.map((row) => ({ id: `id-${row.pmid}`, pmid: row.pmid })),
              error: null,
            }),
            then: (resolve: (value: typeof result) => unknown) => resolve(result),
          };
        },
        delete: () => ({ in: async () => ({ error: null }) }),
        insert: async () => ({ error: null }),
      };
    },
  };

  return {
    client: client as unknown as SupabaseClient,
    upsertedRows: (table: string) => upserts.filter((w) => w.table === table).flatMap((w) => w.rows),
  };
}

describe("storePapers topic classification", () => {
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("writes Jev topic tags for a new paper and records paper_topics", async () => {
    const db = fakeSupabase();
    const classifier = vi.fn<TopicClassifier>(async () => ({
      scores: zeroScores({ food_allergy: 0.91, anaphylaxis: 0.4 }),
      model: MODEL,
    }));

    const result = await storePapers(db.client, "journal-1", [inScope], null, classifier);

    expect(result.inserted).toBe(1);
    expect(db.upsertedRows("papers")[0].topic_tags).toEqual(["food_allergy", "anaphylaxis"]);
    expect(db.upsertedRows("paper_topics")).toEqual([
      expect.objectContaining({
        pmid: inScope.pmid,
        tags: ["food_allergy", "anaphylaxis"],
        model: MODEL,
      }),
    ]);
  });

  it("falls back to keyword tags when the classifier fails", async () => {
    const db = fakeSupabase();
    const classifier = vi.fn<TopicClassifier>(async () => {
      throw new Error("529 overloaded");
    });

    await storePapers(db.client, "journal-1", [inScope], null, classifier);

    const tags = db.upsertedRows("papers")[0].topic_tags as string[];
    expect(tags).toContain("food_allergy");
    expect(db.upsertedRows("paper_topics")).toEqual([]);
  });

  it("uses keyword tags and never touches paper_topics writes when the classifier is off", async () => {
    const db = fakeSupabase();

    await storePapers(db.client, "journal-1", [inScope], null, null);

    const tags = db.upsertedRows("papers")[0].topic_tags as string[];
    expect(tags.length).toBeGreaterThan(0);
    expect(db.upsertedRows("paper_topics")).toEqual([]);
  });
});
